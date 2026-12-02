"""Adaptive ROI Cropper cho chặng leo thang Conformal Flash → Pro (File 3 §1.2, D1).

- Hoạt động hoàn toàn trên RAM (``io.BytesIO``), không ghi đĩa (EC-OPS13).
- Khi hình ảnh bị mờ, đóng mộc đỏ đè chữ số (EC-AI05), hoặc sai lệch tổng:
  1. Gọi ``strip_red_stamp`` khử mộc đỏ HSV nếu phát hiện mộc đè lên chữ.
  2. Tính mật độ biên ngang (Sobel) theo lát cắt đứng để định vị dải bảng số liệu / phí ẩn có
     mật độ chữ cao nhất (tối thiểu 55% chiều cao ảnh + biên an toàn, không cắt cụt dòng số).
  3. Tăng cường độ rõ chữ số bằng CLAHE trên kênh L (không gian màu LAB) + Unsharp Mask nhẹ.
- Fail-safe: nếu byte đầu vào không giải mã được (ảnh tổng hợp/test) → trả nguyên gốc không lỗi.
"""

from __future__ import annotations

import io
from collections.abc import Sequence
from typing import Final

import cv2
import numpy as np
from numpy.typing import NDArray
from PIL import Image, UnidentifiedImageError

from ai_pipeline.vision.scrub import strip_red_stamp

from .conformal import RoutingDecision
from .gemini_client import ImagePart
from .schemas import MultiImageLoanExtraction

MIN_CROP_SIDE_PX: Final = 120
MIN_BAND_RATIO: Final = 0.55
PADDING_RATIO: Final = 0.08
ROI_JPEG_QUALITY: Final = 93
MAX_ROI_IMAGES: Final = 4


def _enhance_legibility(rgb: NDArray[np.uint8]) -> NDArray[np.uint8]:
    """CLAHE trên kênh sáng LAB + làm sắc nét nhẹ giúp tách chữ số nhỏ bị mờ hoặc nén."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    l_eq = clahe.apply(l_chan)
    merged = cv2.merge((l_eq, a_chan, b_chan))
    enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2RGB)
    blurred = cv2.GaussianBlur(enhanced, (0, 0), sigmaX=1.0)
    sharpened = cv2.addWeighted(enhanced, 1.35, blurred, -0.35, 0)
    return np.ascontiguousarray(np.asarray(sharpened, dtype=np.uint8))


def _dense_vertical_band(rgb: NDArray[np.uint8]) -> tuple[int, int]:
    """Tìm dải đứng ``[y0, y1]`` tập trung mật độ chữ/bảng cao nhất (≥ 55% chiều cao)."""
    height = int(rgb.shape[0])
    min_h = max(MIN_CROP_SIDE_PX, round(height * MIN_BAND_RATIO))
    if height <= min_h:
        return 0, height
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    grad_x = np.abs(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3))
    grad_y = np.abs(cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3))
    row_energy = np.mean(grad_x + grad_y, axis=1)
    total_energy = float(np.sum(row_energy))
    if total_energy <= 1e-6:
        return 0, height

    # Cửa sổ trượt kích thước min_h có tổng năng lượng biên lớn nhất.
    cumsum = np.concatenate(([0.0], np.cumsum(row_energy, dtype=np.float64)))
    window_sums = cumsum[min_h:] - cumsum[:-min_h]
    best_start = int(np.argmax(window_sums))
    best_end = best_start + min_h

    # Mở rộng biên an toàn để không cắt cụt dòng tiêu đề / chân trang.
    pad = round(height * PADDING_RATIO)
    y0 = max(0, best_start - pad)
    y1 = min(height, best_end + pad)
    return y0, y1


def _crop_and_enhance_one(part: ImagePart) -> ImagePart:
    try:
        with Image.open(io.BytesIO(part.data)) as opened:
            pil_img = opened.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError):
        return part

    width, height = pil_img.size
    if min(width, height) < MIN_CROP_SIDE_PX:
        return part

    # EC-AI05: tự động khử mộc đỏ nếu mộc đè lên chữ số trong hợp đồng.
    stamp = strip_red_stamp(pil_img)
    working = stamp.image if (stamp.detected and stamp.overlaps_text) else pil_img
    rgb = np.ascontiguousarray(np.asarray(working, dtype=np.uint8))

    y0, y1 = _dense_vertical_band(rgb)
    cropped = rgb[y0:y1, :, :]
    enhanced = _enhance_legibility(cropped)

    out_buf = io.BytesIO()
    Image.fromarray(enhanced, mode="RGB").save(out_buf, format="JPEG", quality=ROI_JPEG_QUALITY)
    return ImagePart(out_buf.getvalue(), "image/jpeg")


def adaptive_roi_crop(
    images: Sequence[ImagePart],
    _extraction: MultiImageLoanExtraction,
    _decision: RoutingDecision,
) -> list[ImagePart]:
    """Cắt vùng ROI giàu bảng số liệu + khử mộc đỏ + CLAHE cho pha leo thang Pro."""
    return [_crop_and_enhance_one(img) for img in images[:MAX_ROI_IMAGES]]


__all__ = ["MIN_CROP_SIDE_PX", "adaptive_roi_crop"]

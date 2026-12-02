"""Kiểm thử D1: Adaptive ROI Cropper + Logprob-Free Split Conformal Nonconformity."""

from __future__ import annotations

import io

from PIL import Image, ImageDraw
from pydantic import SecretStr

from ai_pipeline.extraction.conformal import (
    DEFAULT_CALIBRATED_Q_HAT,
    ConformalRouter,
    EscalationReason,
    arithmetic_residual_ratio,
    nonconformity_score,
)
from ai_pipeline.extraction.gemini_client import ImagePart
from ai_pipeline.extraction.roi import adaptive_roi_crop
from app.core.clock import FakeClock
from app.core.config import Settings
from app.services.audit_pipeline.container import build_pipeline

from ._factory import loan


def _make_contract_image(*, with_red_stamp: bool = False) -> bytes:
    """Ảnh hợp đồng tổng hợp (600×900): nửa dưới có bảng số liệu + tùy chọn mộc đỏ."""
    img = Image.new("RGB", (600, 900), (248, 249, 250))
    draw = ImageDraw.Draw(img)
    for y in range(470, 810, 28):
        draw.rectangle((40, y, 560, y + 12), fill=(20, 24, 30))
        draw.rectangle((40, y + 16, 480, y + 20), fill=(90, 95, 105))
    if with_red_stamp:
        draw.ellipse((180, 520, 420, 740), outline=(220, 20, 20), width=18)
        draw.rectangle((220, 600, 380, 645), fill=(215, 25, 25))
        draw.rectangle((250, 615, 350, 632), fill=(15, 10, 10))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_adaptive_roi_crop_crops_dense_table_band_and_enhances() -> None:
    raw = _make_contract_image(with_red_stamp=False)
    e = loan()
    d = ConformalRouter(q_hat=DEFAULT_CALIBRATED_Q_HAT).decide(e, image_quality=0.3)
    out = adaptive_roi_crop([ImagePart(raw, "image/png")], e, d)
    assert len(out) == 1
    assert out[0].mime_type == "image/jpeg"
    with Image.open(io.BytesIO(out[0].data)) as cropped:
        w, h = cropped.size
        assert w == 600
        assert 480 <= h < 900


def test_adaptive_roi_crop_strips_red_stamp_and_preserves_invalid_bytes() -> None:
    stamped = _make_contract_image(with_red_stamp=True)
    e = loan()
    d = ConformalRouter().decide(e)
    parts = [ImagePart(stamped, "image/png"), ImagePart(b"not-an-image", "image/png")]
    out = adaptive_roi_crop(parts, e, d)
    assert len(out) == 2
    assert out[1].data == b"not-an-image"
    with Image.open(io.BytesIO(out[0].data)) as img:
        assert img.mode == "RGB"


def test_logprob_free_nonconformity_penalizes_blur_mismatch_and_missing_without_logprobs() -> None:
    """Khi không có logprobs, LLM tự khai 0.96 nhưng ảnh mờ/lệch tổng vẫn bị đẩy nonconformity."""
    clean = loan(critical_fields_min_confidence=0.96)
    s_clean = nonconformity_score(clean, calibrated_confidence=0.96, image_quality=0.9)
    assert s_clean <= DEFAULT_CALIBRATED_Q_HAT

    s_blur = nonconformity_score(clean, calibrated_confidence=0.96, image_quality=0.25)
    assert s_blur > DEFAULT_CALIBRATED_Q_HAT

    mismatched = loan(critical_fields_min_confidence=0.96, total_repayment_stated_vnd=12_500_000)
    assert arithmetic_residual_ratio(mismatched) == 0.05
    router = ConformalRouter(q_hat=DEFAULT_CALIBRATED_Q_HAT)
    decision = router.decide(mismatched)
    assert decision.escalate
    assert EscalationReason.CONFORMAL_SCORE in decision.reasons
    assert decision.nonconformity_score >= 0.25

    missing = loan(critical_fields_min_confidence=0.99, missing_critical_page_suspected=True)
    assert nonconformity_score(missing, calibrated_confidence=0.99) >= 0.45


def test_build_pipeline_wires_calibrated_router_and_real_roi_cropper() -> None:
    pipe = build_pipeline([SecretStr("fake-key-0001")], None, Settings(), FakeClock())
    assert pipe is not None
    assert pipe._router.q_hat == DEFAULT_CALIBRATED_Q_HAT
    assert pipe._roi is adaptive_roi_crop

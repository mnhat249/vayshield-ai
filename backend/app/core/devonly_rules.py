"""Luật phát hiện bí mật dev-only/mẫu — NGUỒN DUY NHẤT (backend + infra preflight).

Chỉ dùng stdlib (preflight nạp file này theo đường dẫn, không cần cài backend). Không in giá trị.

Khớp theo TOKEN có biên (không xoá hết dấu phân tách) để từ tự nhiên như ``replacement``,
``LocalDeviceToken``, ``samplekeyboard`` không bị coi là marker.
"""

from __future__ import annotations

import base64
import binascii
import re
import unicodedata
from collections.abc import Callable
from typing import Final

DEV_ONLY_MARKERS: Final = (
    "dev-only",
    "change-me",
    "changeme",
    "replace-me",
    "placeholder",
    "example.invalid",
    "dummy-secret",
    "local-dev",
    "sample-key",
    "not-for-prod",
)

_SEP = r"[\W_]*"
# Marker có biên phải: không được dính chữ cái tiếp theo (replacement, samplekeyboard...).
_RIGHT_BOUNDARY: Final = frozenset(
    {"change-me", "changeme", "replace-me", "placeholder", "local-dev", "sample-key"}
)


def _marker_pattern(marker: str) -> re.Pattern[str]:
    letters = [re.escape(ch) for ch in marker if ch.isalnum()]
    tail = "(?![a-z])" if marker in _RIGHT_BOUNDARY else ""
    return re.compile(_SEP.join(letters) + tail)


_PATTERNS: Final = tuple(_marker_pattern(m) for m in DEV_ONLY_MARKERS)

# Tên biến mà guard của backend kiểm (preflight kiểm đúng danh sách này).
GUARDED_ENV_NAMES: Final = (
    "KMS_MASTER_KEK",
    "KMS_MASTER_KEK_PREV",
    "PEPPER_B2B_PHONE",
    "PEPPER_B2B_PHONE_PREV",
    "PEPPER_MULE_ACCOUNT",
    "PEPPER_MULE_ACCOUNT_PREV",
    "ED25519_POLICY_PRIVATE_KEY",
    "JWT_OPS_SECRET",
    "SANDBOX_VIP_CODE",
    "JUDGE_OPS_QUICK_LOGIN_CODE",
    "VAPID_PRIVATE_KEY",
    "SMS_API_KEY",
    "EMAIL_API_KEY",
)

_MAX_DECODE_DEPTH: Final = 4

# Cyrillic/Greek trông giống Latin xuất hiện trong marker.
CONFUSABLES: Final = str.maketrans(
    {
        "а": "a",
        "е": "e",
        "о": "o",
        "р": "p",
        "с": "c",
        "у": "y",
        "х": "x",
        "і": "i",
        "ј": "j",
        "ѕ": "s",
        "ԁ": "d",
        "һ": "h",
        "ԝ": "w",
        "к": "k",
        "т": "t",
        "м": "m",
        "ѵ": "v",
        "ɡ": "g",
        "ν": "v",
        "ο": "o",
        "ρ": "p",
        "ε": "e",
        "α": "a",
        "ι": "i",
        "κ": "k",
        "τ": "t",
        "υ": "u",
        "χ": "x",
        "η": "n",
        "μ": "u",
    }
)

_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])")


def _strip(text: str) -> str:
    """NFKD (fullwidth → ASCII), bỏ dấu kết hợp (Mn) và ký tự định dạng (Cf, zero-width)."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if unicodedata.category(ch) not in ("Mn", "Cf"))


def fold_variants(text: str) -> tuple[str, str]:
    """(bản gập thường, bản gập có tách camelCase) — giữ dấu phân tách để có biên token."""
    base = _strip(text)
    plain = base.casefold().translate(CONFUSABLES)
    camel = _CAMEL.sub(" ", base).casefold().translate(CONFUSABLES)
    return plain, camel


def _decoded_variants(data: bytes) -> list[bytes]:
    out: list[bytes] = []
    text = data.decode("ascii", "ignore").strip()
    padded = text + "=" * (-len(text) % 4)
    attempts: tuple[Callable[[], bytes], ...] = (
        lambda: base64.b64decode(padded),
        lambda: base64.urlsafe_b64decode(padded),
        lambda: bytes.fromhex(text),
    )
    for attempt in attempts:
        try:
            decoded = attempt()
        except (binascii.Error, ValueError):
            continue
        if decoded and decoded != data:
            out.append(decoded)
    return out


def _is_repeated(data: bytes, *, decoded: bool) -> bool:
    """>=16 ký tự lặp 1 ký tự; dạng đã giải mã chỉ coi toàn-0 là mẫu."""
    if len(data) < 16 or len(set(data)) != 1:
        return False
    return not decoded or data[0] == 0


def _has_marker(text: str) -> bool:
    return any(p.search(v) for v in fold_variants(text) for p in _PATTERNS)


def looks_dev_only(value: str) -> bool:
    """True nếu giá trị (hoặc dạng base64/hex lồng nhau) chứa marker dev-only/mẫu theo token,
    hoặc là chuỗi >=16 ký tự/byte chỉ lặp 1 ký tự (vd toàn ``0``, toàn ``a``)."""
    raw = unicodedata.normalize("NFKC", value).strip()
    frontier: list[bytes] = [raw.encode("utf-8", "ignore")]
    for depth in range(_MAX_DECODE_DEPTH):
        nxt: list[bytes] = []
        for item in frontier:
            if _is_repeated(item, decoded=depth > 0):
                return True
            if _has_marker(item.decode("utf-8", "ignore")):
                return True
            nxt.extend(_decoded_variants(item))
        frontier = nxt
        if not frontier:
            break
    return False

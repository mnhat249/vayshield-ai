"""Preflight secret trước khi chạy compose prod / deploy. Chỉ stdlib. Không in giá trị bí mật.

Dùng:  python infra/scripts/preflight.py infra/prod.env      (exit 1 nếu có lỗi)

Kiểm: KEK + Ed25519 seed = base64 hợp lệ giải ra đúng 32 byte; peppers và JWT_OPS_SECRET >= 32 byte;
mật khẩu DB/Redis không rỗng và không phải mẫu; từ chối giá trị mẫu ("change-me", "DEV-ONLY").
``${VAR:?}`` của compose chỉ chặn biến rỗng, không thay được bước này.
"""

from __future__ import annotations

import base64
import binascii
import re
import sys
import unicodedata
from pathlib import Path

# Giữ đồng bộ với backend/app/core/config.py::_DEV_ONLY_MARKERS (có test tương đương).
DEV_ONLY_MARKERS = (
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
_MAX_DECODE_DEPTH = 4


_CONFUSABLES = str.maketrans(
    {
        "\u0430": "a",
        "\u0435": "e",
        "\u043e": "o",
        "\u0440": "p",
        "\u0441": "c",
        "\u0443": "y",
        "\u0445": "x",
        "\u0456": "i",
        "\u0458": "j",
        "\u0455": "s",
        "\u0501": "d",
        "\u04bb": "h",
        "\u051d": "w",
        "\u043a": "k",
        "\u0442": "t",
        "\u043c": "m",
        "\u0475": "v",
        "\u0261": "g",
        "\u03bd": "v",
        "\u03bf": "o",
        "\u03c1": "p",
        "\u03b5": "e",
        "\u03b1": "a",
        "\u03b9": "i",
        "\u03ba": "k",
        "\u03c4": "t",
        "\u03c5": "u",
        "\u03c7": "x",
        "\u03b7": "n",
        "\u03bc": "u",
    }
)  # Cyrillic/Greek trông giống Latin (giữ đồng bộ với infra/scripts/preflight.py)


def _fold(text: str) -> str:
    folded = unicodedata.normalize("NFKC", text).casefold().translate(_CONFUSABLES)
    return "".join(ch for ch in folded if ch.isalnum())


_FOLDED_MARKERS = tuple(_fold(m) for m in DEV_ONLY_MARKERS)


def _decoded_variants(data: bytes) -> list[bytes]:
    out: list[bytes] = []
    text = data.decode("ascii", "ignore").strip()
    padded = text + "=" * (-len(text) % 4)
    for kind in ("b64", "urlb64", "hex"):
        try:
            if kind == "b64":
                decoded = base64.b64decode(padded)
            elif kind == "urlb64":
                decoded = base64.urlsafe_b64decode(padded)
            else:
                decoded = bytes.fromhex(text)
        except (binascii.Error, ValueError):
            continue
        if decoded and decoded != data:
            out.append(decoded)
    return out


def looks_dev_only(value: str) -> bool:
    """Marker dev-only/mẫu (kể cả base64/hex lồng, fullwidth) hoặc chuỗi lặp 1 ký tự >=16."""
    raw = unicodedata.normalize("NFKC", value).strip()
    frontier: list[bytes] = [raw.encode("utf-8", "ignore")]
    for depth in range(_MAX_DECODE_DEPTH):
        nxt: list[bytes] = []
        for item in frontier:
            if len(item) >= 16 and len(set(item)) == 1 and (depth == 0 or item[0] == 0):
                return True
            folded = _fold(item.decode("utf-8", "ignore"))
            if any(marker in folded for marker in _FOLDED_MARKERS):
                return True
            nxt.extend(_decoded_variants(item))
        frontier = nxt
        if not frontier:
            break
    return False


B64_32 = ("KMS_MASTER_KEK", "ED25519_POLICY_PRIVATE_KEY")
STR_32 = ("PEPPER_B2B_PHONE", "PEPPER_MULE_ACCOUNT", "JWT_OPS_SECRET")
PASSWORDS = ("DB_ADMIN_PASSWORD", "DB_PASSWORD", "REDIS_PASSWORD")
MIN_JUDGE_CODE = 16


def parse_env(text: str) -> dict[str, str]:
    env: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        env[key.strip()] = value.strip().strip("'\"")
    return env


def _b64_32(value: str) -> bool:
    padded = value + "=" * (-len(value) % 4)
    try:
        if "-" in value or "_" in value:
            raw = base64.urlsafe_b64decode(padded.encode("ascii"))
        else:
            raw = base64.b64decode(padded.encode("ascii"), validate=True)
    except (binascii.Error, ValueError):
        return False
    return len(raw) == 32 and not raw.upper().startswith(b"DEV-ONLY")


def check(env: dict[str, str]) -> list[str]:
    """Trả danh sách lỗi (chỉ tên biến + lý do, KHÔNG kèm giá trị)."""
    errors: list[str] = []
    for key in B64_32:
        value = env.get(key, "")
        if not value:
            errors.append(f"{key}: thiếu")
        elif looks_dev_only(value):
            errors.append(f"{key}: là giá trị mẫu")
        elif not _b64_32(value):
            errors.append(f"{key}: phải là base64 của đúng 32 byte")
    for key in STR_32:
        value = env.get(key, "")
        if not value:
            errors.append(f"{key}: thiếu")
        elif looks_dev_only(value):
            errors.append(f"{key}: là giá trị mẫu")
        elif len(value.encode("utf-8")) < 32:
            errors.append(f"{key}: phải >= 32 byte")
    for key in PASSWORDS:
        value = env.get(key, "")
        if not value:
            errors.append(f"{key}: thiếu")
        elif looks_dev_only(value):
            errors.append(f"{key}: là giá trị mẫu")
    redis_pw = env.get("REDIS_PASSWORD", "")
    if redis_pw and not re.fullmatch(r"[A-Za-z0-9]+", redis_pw):
        errors.append("REDIS_PASSWORD: chỉ được gồm [A-Za-z0-9] (nằm trong REDIS_URL)")
    judge = env.get("JUDGE_OPS_QUICK_LOGIN_CODE", "")
    if judge and len(judge) < MIN_JUDGE_CODE:
        errors.append(f"JUDGE_OPS_QUICK_LOGIN_CODE: < {MIN_JUDGE_CODE} ký tự (backend sẽ tắt)")
    cors = env.get("CORS_ORIGINS", "")
    if (
        not cors
        or "*" in cors
        or not all(o.strip().startswith("https://") for o in cors.split(","))
    ):
        errors.append("CORS_ORIGINS: bắt buộc danh sách https://..., không dùng *")
    domain = env.get("PUBLIC_DOMAIN", "")
    if not domain or domain.endswith(".invalid"):
        errors.append("PUBLIC_DOMAIN: thiếu hoặc là giá trị mẫu")
    if env.get("FORWARDED_ALLOW_IPS", "") == "*":
        errors.append("FORWARDED_ALLOW_IPS: không được là *")
    return errors


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print("usage: preflight.py <env-file>")
        return 2
    errors = check(parse_env(Path(args[0]).read_text(encoding="utf-8")))
    for err in errors:
        print(f"FAIL {err}")
    print(f"preflight: {len(errors)} loi")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())

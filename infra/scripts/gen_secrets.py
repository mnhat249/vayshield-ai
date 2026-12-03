"""Sinh bộ bí mật ngẫu nhiên cho deploy (Render/Neon/Upstash hoặc VPS). Chỉ dùng stdlib.

    python infra/scripts/gen_secrets.py            # in ra dạng KEY=VALUE để dán vào dashboard
    python infra/scripts/gen_secrets.py > infra/prod.env.secrets   # KHÔNG commit file này

- KMS_MASTER_KEK, ED25519_POLICY_PRIVATE_KEY: base64 của đúng 32 byte (preflight.py kiểm).
- Pepper, JWT_OPS_SECRET: >= 32 byte ngẫu nhiên.
- JUDGE_OPS_QUICK_LOGIN_CODE: >= 16 ký tự, chỉ chữ + số để dễ in lên tờ A4 và gõ tay.
- DB_APP_PASSWORD: mật khẩu role vayshield_app (chỉ [A-Za-z0-9], nhúng thẳng vào URL được).
Không in gì ra stderr/log ngoài stdout; không ghi file.
"""

from __future__ import annotations

import base64
import os
import secrets
import string

_ALNUM = string.ascii_letters + string.digits
# Bỏ ký tự dễ nhầm khi gõ tay từ giấy (0/O, 1/l/I).
_READABLE = "".join(c for c in string.ascii_uppercase + string.digits if c not in "0O1I")


def b64_32() -> str:
    return base64.b64encode(os.urandom(32)).decode()


def alnum(n: int) -> str:
    return "".join(secrets.choice(_ALNUM) for _ in range(n))


def readable_code(groups: int = 4, size: int = 4) -> str:
    return "-".join("".join(secrets.choice(_READABLE) for _ in range(size)) for _ in range(groups))


def generate() -> dict[str, str]:
    return {
        "KMS_MASTER_KEK": b64_32(),
        "ED25519_POLICY_PRIVATE_KEY": b64_32(),
        "PEPPER_B2B_PHONE": alnum(48),
        "PEPPER_MULE_ACCOUNT": alnum(48),
        "JWT_OPS_SECRET": alnum(48),
        "JUDGE_OPS_QUICK_LOGIN_CODE": readable_code(),
        "DB_APP_PASSWORD": alnum(32),
    }


def main() -> None:
    for key, value in generate().items():
        print(f"{key}={value}")


if __name__ == "__main__":
    main()

"""T04/M1 — guard dev-only không bị lách bằng biến thể; không chặn nhầm khoá ngẫu nhiên."""

from __future__ import annotations

import base64
import secrets

import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import AppEnv, Settings, _looks_dev_only

_B = "dev-only-pepper"
VARIANTS = [
    "DeV-OnLy-key-0123456789abcdef",
    "xxdev.onlyxx-0123456789abcdef",
    "xxdev/onlyxx-0123456789abcdef",
    "xxd e v-onlyxx-0123456789abcdef",
    "ｄｅｖ－ｏｎｌｙ-0123456789abcdef",  # fullwidth
    "CHANGE_ME_please_0123456789",
    "ＣＨＡＮＧＥ－ＭＥ-0123456789",
    _B.encode().hex(),
    base64.b64encode(base64.b64encode(b"prefix-dev-only-secret-xyz")).decode(),
    base64.urlsafe_b64encode(_B.encode().hex().encode()).decode(),
    "a" * 32,
    "Z" * 16,
    "0" * 64,
    base64.b64encode(b"\x00" * 32).decode(),
    ("00" * 32),
    base64.b64encode(b"\xaa" * 32).decode(),
]


@pytest.mark.parametrize("value", VARIANTS)
def test_ec_ops_dev_only_variants_detected(value: str) -> None:
    """EC-OPS: biến thể (hoa/thường, dấu phân tách, fullwidth, hex, base64 lồng) bị bắt."""
    assert _looks_dev_only(SecretStr(value))


def test_ec_ops_no_false_positive_on_random_keys() -> None:
    for _ in range(200):
        assert not _looks_dev_only(SecretStr(secrets.token_urlsafe(32)))
        assert not _looks_dev_only(SecretStr(base64.b64encode(secrets.token_bytes(32)).decode()))
        assert not _looks_dev_only(SecretStr(secrets.token_hex(32)))


def test_ec_ops_error_names_variable_not_value() -> None:
    secret = "xxd e v-onlyxx-0123456789abcdef"
    with pytest.raises(ValidationError) as exc:
        Settings(app_env=AppEnv.STAGING, jwt_ops_secret=secret)  # type: ignore[arg-type]
    text = str(exc.value)
    assert "JWT_OPS_SECRET" in text
    assert secret not in text

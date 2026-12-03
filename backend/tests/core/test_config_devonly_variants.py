"""T04/M1 — guard dev-only không bị lách bằng biến thể; không chặn nhầm khoá ngẫu nhiên."""

from __future__ import annotations

import base64
import secrets
import string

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
    "dev​-only-key-0123456789",  # zero-width chèn giữa
    "d​e‍v-only-key-0123456789",
    "dev-ónly-key-0123456789",  # dấu
    "ChangeMeNow2026",
    "Please_ReplaceMe_123",
    "my-LocalDev-key-0123456789",
    "SampleKey-abc",
    "placeholder-0123456789abcdef",
    base64.b64encode(bytes([7]) * 32).decode(),  # khoá lặp 1 byte (đã giải mã)
    base64.b64encode(bytes([0xFF]) * 32).decode(),
    (bytes([7]) * 32).hex(),
]

NATURAL_WORDS = [  # từ tự nhiên KHÔNG phải marker: không được chặn (backend phải khởi động)
    "replacement-code-for-judges-2026",
    "LocalDeviceToken-abc",
    "DownSampleKeyframes",
    "MyLocalDevelopersKeyHolder",
    "samplekeyboard-9f3a",
    "changemember-2026-judges",
    "placeholders-are-fine-xyz",
]


@pytest.mark.parametrize("value", NATURAL_WORDS)
def test_ec_ops_natural_words_not_flagged(value: str) -> None:
    assert not _looks_dev_only(SecretStr(value))


@pytest.mark.parametrize("value", VARIANTS)
def test_ec_ops_dev_only_variants_detected(value: str) -> None:
    """EC-OPS: biến thể (hoa/thường, dấu phân tách, fullwidth, hex, base64 lồng) bị bắt."""
    assert _looks_dev_only(SecretStr(value))


def test_ec_ops_no_false_positive_on_random_keys() -> None:
    for _ in range(1000):
        assert not _looks_dev_only(SecretStr(secrets.token_urlsafe(32)))
        assert not _looks_dev_only(SecretStr(base64.b64encode(secrets.token_bytes(32)).decode()))
        assert not _looks_dev_only(SecretStr(secrets.token_hex(32)))
        assert not _looks_dev_only(
            SecretStr("".join(secrets.choice(string.ascii_letters) for _ in range(40)))
        )


def test_ec_ops_error_names_variable_not_value() -> None:
    secret = "xxd e v-onlyxx-0123456789abcdef"
    with pytest.raises(ValidationError) as exc:
        Settings(app_env=AppEnv.STAGING, jwt_ops_secret=secret)  # type: ignore[arg-type]
    text = str(exc.value)
    assert "JWT_OPS_SECRET" in text
    assert secret not in text


_GUARDED = [
    "kms_master_kek",
    "kms_master_kek_prev",
    "pepper_b2b_phone",
    "pepper_b2b_phone_prev",
    "pepper_mule_account",
    "pepper_mule_account_prev",
    "ed25519_policy_private_key",
    "jwt_ops_secret",
    "sandbox_vip_code",
    "judge_ops_quick_login_code",
    "vapid_private_key",
    "sms_api_key",
    "email_api_key",
]


def _leaks(text: str, value: str) -> bool:
    return any(value[i : i + 6] in text for i in range(len(value) - 5))


@pytest.mark.parametrize("field", _GUARDED)
@pytest.mark.parametrize("position", ["first", "middle", "last", "env"])
def test_ec_ops_validation_error_never_echoes_secret(
    field: str, position: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """EC-OPS: ValidationError (str/repr) không chứa bất kỳ đoạn >=6 ký tự nào của bí mật."""
    value = "dev-only-" + secrets.token_urlsafe(16)
    others: dict[str, object] = {"log_level": "INFO", "app_version": "9.9.9"}
    if position == "env":
        monkeypatch.setenv(field.upper(), value)
        kwargs: dict[str, object] = {"app_env": AppEnv.STAGING, **others}
    elif position == "first":
        kwargs = {field: value, "app_env": AppEnv.STAGING, **others}
    elif position == "middle":
        kwargs = {"app_env": AppEnv.STAGING, field: value, **others}
    else:
        kwargs = {"app_env": AppEnv.STAGING, **others, field: value}
    with pytest.raises(ValidationError) as exc:
        Settings(**kwargs)  # type: ignore[arg-type]
    for text in (str(exc.value), repr(exc.value)):
        assert field.upper() in text
        assert not _leaks(text, value[len("dev-only-") - 1 :])  # bỏ tiền tố trùng câu lỗi
        assert value not in text


def test_ec_ops_other_validation_errors_keep_field_name() -> None:
    with pytest.raises(ValidationError) as exc:
        Settings(db_pool_size=0)
    assert "db_pool_size" in str(exc.value)


@pytest.mark.parametrize(
    "value",
    [
        "dеv-only-key-0123456789",
        "dev-оnly-key-0123456789",
        "chаnge-me-0123456789abc",
        "dev-onlу-0123456789abcdef",
        "plаceholder-0123456789",
        "dεv-οnly-0123456789abc",
    ],
)
def test_ec_ops_cyrillic_greek_lookalikes_detected(value: str) -> None:
    assert _looks_dev_only(SecretStr(value))


def test_ec_ops_get_settings_error_hides_all_input(monkeypatch: pytest.MonkeyPatch) -> None:
    """EC-OPS: lỗi cấu hình thoát ra không mang input (errors()/json()/traceback)."""
    import traceback

    from app.core.config import get_settings

    get_settings.cache_clear()
    pw = "SuperSecretPw" + secrets.token_hex(6)
    monkeypatch.setenv("APP_ENV", "staging")
    monkeypatch.setenv("DATABASE_URL", f"postgresql+asyncpg://u:{pw}@h:5432/db")
    monkeypatch.setenv("JWT_OPS_SECRET", "dev-only-" + secrets.token_urlsafe(16))
    try:
        with pytest.raises(RuntimeError) as exc:
            get_settings()
    finally:
        get_settings.cache_clear()
    err = exc.value
    assert not hasattr(err, "errors") and not hasattr(err, "json")
    rendered = "".join(traceback.format_exception(err))
    assert pw not in rendered and pw not in repr(err)
    assert "JWT_OPS_SECRET" in str(err)
    assert err.__cause__ is None and err.__suppress_context__

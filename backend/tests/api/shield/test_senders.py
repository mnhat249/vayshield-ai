"""R05: Unit test cổng Email (Resend) & SMS (HTTPS Webhook) dự phòng (không gọi mạng thật)."""

from __future__ import annotations

import json

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import AppEnv, Settings
from app.core.schemas.family import FallbackContact
from app.services.realtime.senders import (
    CompositeFallbackSender,
    FakeSmsSender,
    ResendEmailSender,
    UnconfiguredSmsSender,
    WebhookSmsSender,
    build_sms_sender,
    is_allowed_webhook_url,
)

EMAIL_CONTACT = FallbackContact(channel="EMAIL", value="guardian@example.com")
SMS_CONTACT = FallbackContact(channel="SMS", value="+84901234567")


@pytest.mark.parametrize(
    ("url", "allowed"),
    [
        ("https://api.resend.com/emails", True),
        ("https://sms.partner.vn/v1/send", True),
        ("https://sms.partner.vn:443/v1/send", True),
        ("http://api.resend.com/emails", False),
        ("https://localhost/send", False),
        ("https://127.0.0.1/send", False),
        ("https://169.254.169.254/latest/meta-data", False),
        ("https://10.0.0.5/send", False),
        ("https://192.168.1.1/send", False),
        ("https://service.internal/send", False),
        ("https://user:pass@api.resend.com/emails", False),
        ("https://api.resend.com:8443/emails", False),
    ],
)
def test_webhook_url_ssrf_guard(url: str, allowed: bool) -> None:
    assert is_allowed_webhook_url(url) is allowed


async def test_resend_email_sender_delivers_zero_amount_and_logs_no_pii(
    caplog: pytest.LogCaptureFixture,
) -> None:
    seen: list[tuple[str, str, dict[str, object]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(
            (
                str(request.url),
                request.headers.get("authorization", ""),
                json.loads(request.content.decode()),
            )
        )
        return httpx.Response(200, json={"id": "em_123"})

    sender = ResendEmailSender(
        api_key="re_test_secret_key",
        from_address="alert@vayshield.vn",
        transport=httpx.MockTransport(handler),
    )
    ok = await sender.send(EMAIL_CONTACT, "Cảnh báo khẩn cấp từ người thân")
    assert ok is True
    assert len(seen) == 1
    url, auth, body = seen[0]
    assert url == "https://api.resend.com/emails"
    assert auth == "Bearer re_test_secret_key"
    assert body["to"] == ["guardian@example.com"]
    assert body["from"] == "alert@vayshield.vn"
    # Từ chối sai kênh (SMS gửi vào EmailSender)
    assert await sender.send(SMS_CONTACT, "x") is False
    assert "guardian@example.com" not in caplog.text


async def test_resend_email_sender_handles_http_error_and_network_error(
    caplog: pytest.LogCaptureFixture,
) -> None:
    fail_sender = ResendEmailSender(
        api_key="re_key",
        from_address="alert@vayshield.vn",
        transport=httpx.MockTransport(lambda _r: httpx.Response(429, text="rate limit")),
    )
    assert await fail_sender.send(EMAIL_CONTACT, "SOS") is False

    def boom(_r: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network down")

    err_sender = ResendEmailSender(
        api_key="re_key",
        from_address="alert@vayshield.vn",
        transport=httpx.MockTransport(boom),
    )
    assert await err_sender.send(EMAIL_CONTACT, "SOS") is False
    assert "guardian@example.com" not in caplog.text


async def test_webhook_sms_sender_delivers_and_rejects_ssrf(
    caplog: pytest.LogCaptureFixture,
) -> None:
    seen: list[tuple[str, dict[str, object]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.headers.get("x-api-secret", ""), json.loads(request.content.decode())))
        return httpx.Response(202, json={"queued": True})

    sender = WebhookSmsSender(
        base_url="https://sms.partner.vn/send",
        api_key="sms_key",
        sender_id="VAYSHIELD",
        api_secret="sms_sec",
        transport=httpx.MockTransport(handler),
    )
    assert await sender.send(SMS_CONTACT, "Cảnh báo khẩn") is True
    assert seen == [
        ("sms_sec", {"sender_id": "VAYSHIELD", "to": "+84901234567", "message": "Cảnh báo khẩn"})
    ]
    assert await sender.send(EMAIL_CONTACT, "x") is False

    ssrf = WebhookSmsSender(
        base_url="https://127.0.0.1/send",
        api_key="k",
        sender_id="VAYSHIELD",
        transport=httpx.MockTransport(handler),
    )
    assert await ssrf.send(SMS_CONTACT, "x") is False
    assert "+84901234567" not in caplog.text


async def test_composite_sender_routes_by_channel() -> None:
    sms_fake = FakeSmsSender()
    email_fake = FakeSmsSender()
    comp = CompositeFallbackSender(sms=sms_fake, email=email_fake)
    assert await comp.send(SMS_CONTACT, "sms-msg") is True
    assert await comp.send(EMAIL_CONTACT, "email-msg") is True
    assert len(sms_fake.sent) == 1 and sms_fake.sent[0][0] == SMS_CONTACT
    assert len(email_fake.sent) == 1 and email_fake.sent[0][0] == EMAIL_CONTACT


def _prod_base() -> dict[str, object]:
    return {
        "app_env": AppEnv.PRODUCTION,
        "database_url": "postgresql+asyncpg://u:p@db/x",
        "redis_url": "redis://r:6379/0",
        "pepper_b2b_phone": "real-prod-phone-pepper-1234567890abcdef",
        "pepper_mule_account": "real-prod-mule-pepper-1234567890abcdef",
        "kms_master_kek": "MTIzNDU2Nzg5MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTI=",
        "ed25519_policy_private_key": "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY=",
        "jwt_ops_secret": "real-prod-jwt-secret-1234567890abcdef12",
        "cors_origins": ["https://vayshield.vn"],
    }


def test_build_sms_sender_wiring_and_prod_fail_closed() -> None:
    local_cfg = Settings(app_env=AppEnv.LOCAL)
    assert isinstance(build_sms_sender(local_cfg), FakeSmsSender)

    prod_unconfigured = Settings(**_prod_base())  # type: ignore[arg-type]
    assert isinstance(build_sms_sender(prod_unconfigured), UnconfiguredSmsSender)

    prod_resend = Settings(
        **_prod_base(),  # type: ignore[arg-type]
        email_provider="resend",
        email_api_key=SecretStr("re_live_1234567890abcdef"),
        email_from="alert@vayshield.vn",
    )
    built = build_sms_sender(prod_resend)
    assert isinstance(built, CompositeFallbackSender)
    assert isinstance(built.email, ResendEmailSender)
    assert isinstance(built.sms, UnconfiguredSmsSender)

    prod_both = Settings(
        **_prod_base(),  # type: ignore[arg-type]
        email_provider="resend",
        email_api_key=SecretStr("re_live_1234567890abcdef"),
        email_from="alert@vayshield.vn",
        sms_provider="webhook",
        sms_api_base_url="https://sms.partner.vn/v1/send",
        sms_api_key=SecretStr("sms_live_1234567890abcdef"),
    )
    both = build_sms_sender(prod_both)
    assert isinstance(both, CompositeFallbackSender)
    assert isinstance(both.sms, WebhookSmsSender)
    assert isinstance(both.email, ResendEmailSender)

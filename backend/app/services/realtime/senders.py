"""Cổng gửi Web Push (VAPID) và SMS/Email dự phòng (File 4 §4.2(C), EC-DB14, R05).

- ``VapidPushSender`` dùng ``pywebpush`` (chạy trong threadpool). 404/410 → ``PushResult.GONE``
  (EC-DB14). Chỉ dựng khi có ``VAPID_PRIVATE_KEY``.
- ``ResendEmailSender`` gửi Email Zero-Amount qua ``https://api.resend.com/emails`` (``httpx``).
- ``WebhookSmsSender`` gửi SMS Zero-Amount qua cổng HTTPS đối tác (chặn SSRF private/loopback).
- ``CompositeFallbackSender`` định tuyến tự động theo ``contact.channel`` (``EMAIL`` / ``SMS``).
- Production fail-closed: thiếu cấu hình → ``UnconfiguredSmsSender`` (trả ``False`` + log lỗi,
  KHÔNG bao giờ log SĐT/email hoặc nội dung tin nhắn).
"""

from __future__ import annotations

import asyncio
import ipaddress
from enum import StrEnum
from typing import Final, Protocol
from urllib.parse import urlsplit

import httpx

from app.core.config import Settings
from app.core.logging import get_logger
from app.core.schemas.family import FallbackContact, WebPushSubscription
from app.core.schemas.realtime import PushPayload

logger = get_logger("vayshield.realtime.senders")

ALLOWED_PUSH_HOST_SUFFIXES: Final = (
    "fcm.googleapis.com",
    "push.apple.com",
    "push.services.mozilla.com",
    "notify.windows.com",
    "push.api.chrome.google.com",
)
PUSH_TTL_S: Final = 60
RESEND_EMAILS_URL: Final = "https://api.resend.com/emails"
FALLBACK_HTTP_TIMEOUT_S: Final = 5.0
RESEND_SUBJECT_VI: Final = "[VayShield AI] Cảnh báo khẩn cấp từ người thân"
_SMS_HTTP_PROVIDERS: Final = frozenset({"webhook", "speedsms", "http"})
_FORBIDDEN_HOST_SUFFIXES: Final = (".localhost", ".local", ".internal", ".invalid")


class PushResult(StrEnum):
    DELIVERED = "DELIVERED"
    GONE = "GONE"  # 404/410: subscription chết (EC-DB14)
    FAILED = "FAILED"  # lỗi tạm thời/khác


class PushSender(Protocol):
    async def send(self, subscription: WebPushSubscription, payload: PushPayload) -> PushResult: ...


class SmsSender(Protocol):
    async def send(self, contact: FallbackContact, message_vi: str) -> bool: ...


def _https_443_host(url: str) -> str | None:
    """Host chữ thường nếu ``url`` là HTTPS cổng 443, không userinfo, host ASCII; khác → ``None``.

    KHÔNG BAO GIỜ ném (X1): ``urlsplit``/``.hostname``/``.port`` ném ``ValueError`` với IPv6 sai
    (``https://[zz/x``), cổng ngoài 0–65535 hoặc không phải số, netloc chứa ký tự Unicode chuẩn hoá
    NFKC thành ``/?#@:`` — mọi ca đó coi là URL không hợp lệ.
    """
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:  # gồm cả UnicodeError
        return None
    if parts.scheme != "https" or not host or port not in (None, 443) or "@" in parts.netloc:
        return None
    if not host.isascii():  # host Unicode/đồng hình: cấu hình hợp lệ phải dùng punycode
        return None
    return host


def is_allowed_push_endpoint(endpoint: str) -> bool:
    host = _https_443_host(endpoint)
    if host is None:
        return False
    return any(host == s or host.endswith("." + s) for s in ALLOWED_PUSH_HOST_SUFFIXES)


def is_allowed_webhook_url(url: str) -> bool:
    """Chỉ nhận HTTPS công khai cổng 443, chặn loopback/RFC1918/link-local để chống SSRF.

    URL xấu (không phân tích được) → ``False``, không ném (X1)."""
    raw_host = _https_443_host(url)
    if raw_host is None:
        return False
    host = raw_host.rstrip(".")
    if not host:
        return False
    if host == "localhost" or any(host.endswith(suf) for suf in _FORBIDDEN_HOST_SUFFIXES):
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return "." in host
    return ip.is_global


class FakePushSender:
    """Ghi lại các lần gửi; ``results`` quy định kết quả theo endpoint (mặc định DELIVERED)."""

    def __init__(self, results: dict[str, PushResult] | None = None) -> None:
        self.results = results or {}
        self.sent: list[tuple[str, PushPayload]] = []

    async def send(self, subscription: WebPushSubscription, payload: PushPayload) -> PushResult:
        self.sent.append((subscription.endpoint, payload))
        return self.results.get(subscription.endpoint, PushResult.DELIVERED)


class FakeSmsSender:
    def __init__(self, ok: bool = True) -> None:
        self.ok = ok
        self.sent: list[tuple[FallbackContact, str]] = []

    async def send(self, contact: FallbackContact, message_vi: str) -> bool:
        self.sent.append((contact, message_vi))
        return self.ok


class UnconfiguredPushSender:
    async def send(self, subscription: WebPushSubscription, payload: PushPayload) -> PushResult:
        logger.error("push_not_configured: thiếu VAPID_PRIVATE_KEY, không thể gửi Web Push")
        return PushResult.FAILED


class UnconfiguredSmsSender:
    async def send(self, contact: FallbackContact, message_vi: str) -> bool:
        logger.error("sms_provider_not_configured: không gửi được SMS/Email dự phòng")
        return False


class ResendEmailSender:
    """Gửi Email dự phòng Zero-Amount qua Resend REST API (không log địa chỉ email/nội dung)."""

    def __init__(
        self,
        api_key: str,
        from_address: str,
        *,
        endpoint: str = RESEND_EMAILS_URL,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._api_key = api_key
        self._from = from_address
        self._endpoint = endpoint
        self._transport = transport

    async def send(self, contact: FallbackContact, message_vi: str) -> bool:
        if contact.channel != "EMAIL" or "@" not in contact.value:
            return False
        if not is_allowed_webhook_url(self._endpoint):
            return False
        payload = {
            "from": self._from,
            "to": [contact.value],
            "subject": RESEND_SUBJECT_VI,
            "text": message_vi,
        }
        try:
            async with httpx.AsyncClient(
                timeout=FALLBACK_HTTP_TIMEOUT_S, transport=self._transport
            ) as client:
                resp = await client.post(
                    self._endpoint,
                    headers={"Authorization": f"Bearer {self._api_key}"},
                    json=payload,
                )
        except Exception:
            logger.warning("resend_email_network_error")
            return False
        if 200 <= resp.status_code < 300:
            return True
        logger.warning("resend_email_failed", extra={"status_code": resp.status_code})
        return False


class WebhookSmsSender:
    """Gửi SMS dự phòng qua cổng HTTPS đối tác (chặn SSRF, không log số điện thoại)."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        sender_id: str,
        *,
        api_secret: str | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url
        self._api_key = api_key
        self._sender_id = sender_id
        self._api_secret = api_secret
        self._transport = transport

    async def send(self, contact: FallbackContact, message_vi: str) -> bool:
        if contact.channel != "SMS" or not is_allowed_webhook_url(self._base_url):
            return False
        headers = {"Authorization": f"Bearer {self._api_key}"}
        if self._api_secret:
            headers["X-Api-Secret"] = self._api_secret
        payload = {
            "sender_id": self._sender_id,
            "to": contact.value,
            "message": message_vi,
        }
        try:
            async with httpx.AsyncClient(
                timeout=FALLBACK_HTTP_TIMEOUT_S, transport=self._transport
            ) as client:
                resp = await client.post(self._base_url, headers=headers, json=payload)
        except Exception:
            logger.warning("webhook_sms_network_error")
            return False
        if 200 <= resp.status_code < 300:
            return True
        logger.warning("webhook_sms_failed", extra={"status_code": resp.status_code})
        return False


class CompositeFallbackSender:
    """Định tuyến kênh dự phòng: ``EMAIL`` → EmailSender, ``SMS`` → SmsSender."""

    def __init__(self, *, sms: SmsSender, email: SmsSender) -> None:
        self.sms = sms
        self.email = email

    async def send(self, contact: FallbackContact, message_vi: str) -> bool:
        if contact.channel == "EMAIL":
            return await self.email.send(contact, message_vi)
        return await self.sms.send(contact, message_vi)


class VapidPushSender:
    def __init__(self, private_key: str, subject: str) -> None:
        self._private_key = private_key
        self._subject = subject

    def _send_sync(self, subscription: WebPushSubscription, payload: PushPayload) -> PushResult:
        from pywebpush import WebPushException, webpush

        try:
            webpush(
                subscription_info=subscription.model_dump(mode="json"),
                data=payload.model_dump_json(),
                vapid_private_key=self._private_key,
                vapid_claims={"sub": self._subject},
                ttl=PUSH_TTL_S,
                headers={"Urgency": "high"},
                timeout=5,
            )
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            return PushResult.GONE if status in (404, 410) else PushResult.FAILED
        except Exception:
            return PushResult.FAILED
        return PushResult.DELIVERED

    async def send(self, subscription: WebPushSubscription, payload: PushPayload) -> PushResult:
        if not is_allowed_push_endpoint(subscription.endpoint):
            return PushResult.FAILED
        return await asyncio.to_thread(self._send_sync, subscription, payload)


def build_push_sender(settings: Settings) -> PushSender:
    if settings.vapid_private_key is None:
        return UnconfiguredPushSender()
    return VapidPushSender(settings.vapid_private_key.get_secret_value(), settings.vapid_subject)


def _build_sms_channel(settings: Settings) -> SmsSender:
    provider = settings.sms_provider.strip().lower()
    if (
        provider in _SMS_HTTP_PROVIDERS
        and settings.sms_api_base_url
        and is_allowed_webhook_url(settings.sms_api_base_url)
        and settings.sms_api_key is not None
    ):
        return WebhookSmsSender(
            base_url=settings.sms_api_base_url,
            api_key=settings.sms_api_key.get_secret_value(),
            sender_id=settings.sms_sender_id,
            api_secret=settings.sms_api_secret.get_secret_value()
            if settings.sms_api_secret is not None
            else None,
        )
    if provider == "fake" and not settings.is_production:
        return FakeSmsSender()
    return UnconfiguredSmsSender()


def _build_email_channel(settings: Settings) -> SmsSender:
    provider = settings.email_provider.strip().lower()
    if provider == "resend" and settings.email_api_key is not None and "@" in settings.email_from:
        return ResendEmailSender(
            api_key=settings.email_api_key.get_secret_value(),
            from_address=settings.email_from,
        )
    if provider == "fake" and not settings.is_production:
        return FakeSmsSender()
    return UnconfiguredSmsSender()


def build_sms_sender(settings: Settings) -> SmsSender:
    """Dựng cổng fallback SMS/Email; giữ tương thích với test cũ khi cả 2 kênh cùng fake/rỗng."""
    sms_ch = _build_sms_channel(settings)
    email_ch = _build_email_channel(settings)
    if isinstance(sms_ch, FakeSmsSender) and isinstance(email_ch, FakeSmsSender):
        return sms_ch
    if isinstance(sms_ch, UnconfiguredSmsSender) and isinstance(email_ch, UnconfiguredSmsSender):
        return sms_ch
    return CompositeFallbackSender(sms=sms_ch, email=email_ch)

"""X1: validator URL Web Push / webhook KHÔNG BAO GIỜ ném — URL xấu → ``False`` → 422, không 500.

``urlsplit(...).port`` / ``.hostname`` ném ``ValueError`` với IPv6 sai (``https://[zz/x``), cổng
ngoài 0–65535, cổng không phải số, hoặc netloc chứa ký tự Unicode chuẩn hoá NFKC thành ``/?#@:``.
Trước khi sửa, ``POST /api/v1/family/pair-confirm`` trả HTTP 500 và KHÔNG tăng ``fail_attempts``.
"""

from __future__ import annotations

from collections.abc import Callable

import fakeredis
import httpx
import pytest

from app.core.clock import FakeClock
from app.core.config import AppEnv, Settings
from app.core.schemas.family import FallbackContact, WebPushSubscription
from app.core.schemas.realtime import PushPayload
from app.services.realtime.container import RealtimeServices
from app.services.realtime.pairing import pair_code_key
from app.services.realtime.senders import (
    PushResult,
    ResendEmailSender,
    VapidPushSender,
    WebhookSmsSender,
    build_sms_sender,
    is_allowed_push_endpoint,
    is_allowed_webhook_url,
)

from ._flows import PUSH_SUB
from ._helpers import DEVICE_A, signed_post

CONFIRM = "/api/v1/family/pair-confirm"
SMS_CONTACT = FallbackContact(channel="SMS", value="+84901234567")
EMAIL_CONTACT = FallbackContact(channel="EMAIL", value="guardian@example.com")

Validator = Callable[[str], bool]
VALIDATORS: list[Validator] = [is_allowed_push_endpoint, is_allowed_webhook_url]

# URL xấu: mỗi ca phải trả False cho CẢ 2 validator, không ném.
MALFORMED_URLS: list[str] = [
    "https://[zz/x",  # IPv6 sai: thiếu "]" → urlsplit ném ValueError
    "https://[zz]/x",  # IPv6 literal không hợp lệ → .hostname/.port ném
    "https://[::1]/x",  # IPv6 loopback hợp lệ về cú pháp
    "https://[::ffff:127.0.0.1]/x",  # IPv4-mapped loopback
    "https://fcm.googleapis.com:0/x",  # cổng 0
    "https://fcm.googleapis.com:65536/x",  # cổng > 65535 → .port ném
    "https://fcm.googleapis.com:99999/x",  # cổng > 65535 → .port ném
    "https://fcm.googleapis.com:abc/x",  # cổng không phải số → .port ném
    "https://fcm.googleapis.com:-1/x",  # cổng âm → .port ném
    "https://user@fcm.googleapis.com/x",  # userinfo
    "https://user:pw@fcm.googleapis.com/x",  # userinfo đủ
    "https://:pw@fcm.googleapis.com/x",  # userinfo username rỗng (lách kiểm .username)
    "https://evil.example＃@fcm.googleapis.com/x",  # "＃" NFKC → "#" → urlsplit ném
    "https://fcm.googleapis.com／x",  # "／" NFKC → "/" → urlsplit ném
    "https://ｆcm.googleapis.com/x",  # host Unicode (fullwidth, đồng hình)
    "https://fcm.googleapis.com.xn--évil.vn/x",  # host Unicode lẫn punycode giả
    "",  # rỗng
    "https://",  # không có host
    "https:///x",  # host rỗng
    "http://fcm.googleapis.com/x",  # không phải HTTPS
    "fcm.googleapis.com/x",  # thiếu scheme
]


@pytest.mark.parametrize("url", MALFORMED_URLS)
@pytest.mark.parametrize("validator", VALIDATORS, ids=lambda f: f.__name__)
def test_x1_validators_never_raise_and_reject_malformed(validator: Validator, url: str) -> None:
    """X1: input xấu → False (không ValueError/UnicodeError lọt ra ngoài)."""
    assert validator(url) is False


@pytest.mark.parametrize(
    ("url", "push_ok", "webhook_ok"),
    [
        ("https://fcm.googleapis.com/fcm/send/abc", True, True),
        ("https://fcm.googleapis.com:443/fcm/send/abc", True, True),
        ("https://FCM.GoogleAPIs.com/fcm/send/abc", True, True),
        ("https://web.push.apple.com/QABC", True, True),
        ("https://sms.partner.vn/v1/send", False, True),
        ("https://[2001:4860:4860::8888]/send", False, True),  # IPv6 công khai hợp lệ
        ("https://fcm.googleapis.com.evil.vn/x", False, True),  # đuôi giả, không phải push host
    ],
)
def test_x1_valid_urls_still_classified_correctly(
    url: str, push_ok: bool, webhook_ok: bool
) -> None:
    """X1: sửa không làm hỏng ca hợp lệ (đối chứng dương)."""
    assert is_allowed_push_endpoint(url) is push_ok
    assert is_allowed_webhook_url(url) is webhook_ok


# ------------------------------------------------------------------------------- sender


@pytest.mark.parametrize(
    "bad_url",
    ["https://[zz/x", "https://sms.partner.vn:99999/send", "https://sms.partner.vn:abc/s"],
)
async def test_x1_webhook_sms_sender_rejects_malformed_base_url_quietly(bad_url: str) -> None:
    """X1: base URL SMS xấu → send() trả False êm, không gọi mạng, không ném."""
    called: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        called.append(request)
        return httpx.Response(202)

    sender = WebhookSmsSender(
        base_url=bad_url, api_key="k", sender_id="VAYSHIELD", transport=httpx.MockTransport(handler)
    )
    assert await sender.send(SMS_CONTACT, "x") is False
    assert called == []


@pytest.mark.parametrize("bad_url", ["https://[zz/x", "https://api.resend.com:99999/emails"])
async def test_x1_resend_email_sender_rejects_malformed_endpoint_quietly(bad_url: str) -> None:
    called: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        called.append(request)
        return httpx.Response(200)

    sender = ResendEmailSender(
        api_key="k",
        from_address="alert@vayshield.vn",
        endpoint=bad_url,
        transport=httpx.MockTransport(handler),
    )
    assert await sender.send(EMAIL_CONTACT, "x") is False
    assert called == []


async def test_x1_vapid_push_sender_rejects_malformed_endpoint_quietly() -> None:
    """X1: subscription đã lưu có endpoint xấu → FAILED, không ném, không gọi pywebpush."""
    sub = WebPushSubscription.model_validate(
        {"endpoint": "https://fcm.googleapis.com:99999/x", "keys": PUSH_SUB["keys"]}
    )
    payload = PushPayload(
        kind="EMERGENCY_ALERT", title_vi="Cảnh báo", body_vi="Mở app", open_path="/guardian"
    )
    sender = VapidPushSender(private_key="unused", subject="mailto:ops@vayshield.vn")
    assert await sender.send(sub, payload) is PushResult.FAILED


@pytest.mark.parametrize("bad_url", ["https://[zz/x", "https://sms.partner.vn:99999/send"])
def test_x1_build_sms_sender_with_malformed_base_url_does_not_raise(bad_url: str) -> None:
    """X1: ``SMS_API_BASE_URL`` xấu → không dựng WebhookSmsSender, không ném khi khởi động."""
    cfg = Settings(
        app_env=AppEnv.LOCAL,
        sms_provider="webhook",
        sms_api_base_url=bad_url,
        sms_api_key="sms_key_1234567890abcdef",  # type: ignore[arg-type]
    )
    assert not isinstance(build_sms_sender(cfg), WebhookSmsSender)


# ------------------------------------------------------------------------------ API


async def _init_code(client: httpx.AsyncClient, clock: FakeClock) -> str:
    r = await signed_post(
        client, clock, "/api/v1/family/pair-init", {"guardian_alias": "Con trai"}, DEVICE_A
    )
    assert r.status_code == 201, r.text
    return str(r.json()["pairing_code"])


async def _confirm_with_endpoint(
    client: httpx.AsyncClient, code: str, endpoint: str
) -> httpx.Response:
    sub = {"endpoint": endpoint, "keys": PUSH_SUB["keys"]}
    return await client.post(
        CONFIRM, json={"pairing_code": code, "consent_accepted": True, "webpush_subscription": sub}
    )


@pytest.mark.parametrize(
    "endpoint",
    [
        "https://[zz/x",
        "https://fcm.googleapis.com:99999/x",
        "https://fcm.googleapis.com:abc/x",
    ],
)
async def test_x1_pair_confirm_malformed_endpoint_is_422_not_500_and_counts_attempt(
    client: httpx.AsyncClient,
    services: RealtimeServices,
    fake_clock: FakeClock,
    redis: fakeredis.FakeAsyncRedis,
    endpoint: str,
) -> None:
    """X1: endpoint xấu → 422 ``body.webpush_subscription.endpoint``/``not_allowed`` và
    ``fail_attempts`` tăng y như endpoint ngoài allowlist (cùng nhánh đếm sai trong Lua)."""
    code = await _init_code(client, fake_clock)
    r = await _confirm_with_endpoint(client, code, endpoint)
    assert r.status_code == 422, r.text
    err = r.json()["error"]
    assert err["code"] == "VALIDATION_ERROR"
    assert {"field": "body.webpush_subscription.endpoint", "issue": "not_allowed"} in [
        {"field": d["field"], "issue": d["issue"]} for d in err["details"]
    ]
    assert endpoint not in r.text  # không phản hồi lại endpoint (PII/URL)
    assert await redis.hget(pair_code_key(code), "fail_attempts") == "1"


async def test_x1_malformed_endpoint_counts_same_as_off_allowlist_and_locks_after_3(
    client: httpx.AsyncClient,
    services: RealtimeServices,
    fake_clock: FakeClock,
    redis: fakeredis.FakeAsyncRedis,
) -> None:
    """X1: endpoint ngoài allowlist và endpoint xấu cùng đếm vào 3 lần sai của MÃ → lần 3 bị 423."""
    code = await _init_code(client, fake_clock)
    off_allowlist = await _confirm_with_endpoint(client, code, "https://169.254.169.254/latest")
    assert off_allowlist.status_code == 422
    assert await redis.hget(pair_code_key(code), "fail_attempts") == "1"
    malformed = await _confirm_with_endpoint(client, code, "https://[zz/x")
    assert malformed.status_code == 422
    assert await redis.hget(pair_code_key(code), "fail_attempts") == "2"
    third = await _confirm_with_endpoint(client, code, "https://fcm.googleapis.com:99999/x")
    assert third.status_code == 423
    assert third.json()["error"]["code"] == "PAIRING_LOCKED"

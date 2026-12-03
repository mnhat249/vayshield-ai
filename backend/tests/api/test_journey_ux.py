"""Kiểm thử Phase U1: StateBackend local fallback, Journey BFF, 1-tap sample SSE & quick-calc."""

from __future__ import annotations

import json

import httpx
import pytest

from app.core import redis as core_redis
from app.core.config import AppEnv, Settings, get_settings


async def test_local_env_redis_fallback_eliminates_503() -> None:
    """APP_ENV=local không cấu hình REDIS_URL vẫn khởi tạo FakeAsyncRedis trong tiến trình."""
    core_redis.set_redis_client(None)
    try:
        local_cfg = Settings(app_env=AppEnv.LOCAL, redis_url=None, database_url=None)
        client = core_redis.init_redis(local_cfg)
        assert client is not None
        assert core_redis.storage_mode() == "local_memory"
        assert await client.ping() is True
    finally:
        await core_redis.close_redis()


async def test_journey_bootstrap_returns_three_samples(client: httpx.AsyncClient) -> None:
    resp = await client.get("/api/v1/journey/bootstrap")
    assert resp.status_code == 200
    body = resp.json()
    assert body["server_ready"] is True
    assert body["storage_mode"] in ("redis", "local_memory", "unconfigured")
    ids = [s["sample_id"] for s in body["quick_samples"]]
    assert ids == ["loan_shark_35pct", "fake_fe_credit_qr", "clean_bank_loan"]


@pytest.mark.parametrize(
    ("sample_id", "expected_verdict"),
    [
        ("loan_shark_35pct", "V_RED_CRIMINAL_USURY"),
        ("fake_fe_credit_qr", "V_RED_ADVANCE_FEE"),
        ("clean_bank_loan", "V_GREEN_TRANSPARENT"),
    ],
)
async def test_journey_try_sample_streams_five_real_sse_phases(
    client: httpx.AsyncClient, sample_id: str, expected_verdict: str
) -> None:
    resp = await client.post(
        f"/api/v1/journey/try-sample/{sample_id}",
        json={"daily_wage_vnd": 350_000},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")
    events: list[tuple[str, dict[str, object]]] = []
    cur_event = ""
    for line in resp.text.splitlines():
        if line.startswith("event: "):
            cur_event = line.removeprefix("event: ").strip()
        elif line.startswith("data: ") and cur_event:
            events.append((cur_event, json.loads(line.removeprefix("data: "))))
            cur_event = ""
    names = [name for name, _ in events]
    assert names == [
        "audit.sanitized",
        "audit.vietqr_decoded",
        "audit.fields_extracted",
        "audit.verdict_computed",
        "audit.legal_explained",
    ]
    verdict_payload = dict(events[3][1])
    assert verdict_payload["verdict_code"] == expected_verdict


async def test_journey_quick_calculate_deterministic(client: httpx.AsyncClient) -> None:
    resp = await client.post(
        "/api/v1/journey/quick-calculate",
        json={
            "nominal_principal_vnd": 10_000_000,
            "net_disbursed_vnd": 6_500_000,
            "total_repayment_vnd": 10_800_000,
            "tenure_days": 14,
            "daily_wage_vnd": 350_000,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["verdict_code"] == "V_RED_CRIMINAL_USURY"
    assert body["apr_vn_365"] > 500
    assert body["lost_workdays"] > 10
    assert len(body["cited_clauses"]) >= 1


async def test_local_zero_infra_ecdsa_end_to_end_never_503(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Chạy thật toàn luồng ECDSA ở APP_ENV=local không Postgres/Redis/Ed25519 env → 0 lỗi 503.

    Một số thành phần (container audit, device_auth) đọc ``get_settings()`` từ biến môi trường
    chứ không từ ``Settings`` truyền vào ``create_app``. CI đặt ``APP_ENV=test`` nên phải ép môi
    trường về local thật, nếu không test đo nhầm chế độ strict và luôn nhận 503.
    """
    monkeypatch.setenv("APP_ENV", "local")
    for var in ("DATABASE_URL", "REDIS_URL"):
        monkeypatch.delenv(var, raising=False)
    get_settings.cache_clear()
    import base64
    import time

    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    from app.main import create_app
    from app.security.device_auth import canonical_device_message

    core_redis.set_redis_client(None)
    cfg = Settings(app_env=AppEnv.LOCAL, database_url=None, redis_url=None, log_json=False)
    local_app = create_app(cfg)
    priv = ec.generate_private_key(ec.SECP256R1())
    pub_b64 = base64.b64encode(
        priv.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )
    ).decode()

    def sign(device_id: str, method: str, path: str, body: bytes) -> dict[str, str]:
        ts = int(time.time())
        msg = canonical_device_message(method, path, ts, body)
        sig = priv.sign(msg, ec.ECDSA(hashes.SHA256()))
        sig_b64 = base64.urlsafe_b64encode(sig).rstrip(b"=").decode()
        return {"X-VayShield-Device-Signature": f"v1;device_id={device_id};ts={ts};sig={sig_b64}"}

    try:
        async with (
            local_app.router.lifespan_context(local_app),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=local_app), base_url="http://localtest"
            ) as c,
        ):
            reg = await c.post(
                "/api/v1/devices/register",
                json={
                    "public_key_spki_b64": pub_b64,
                    "platform_type": "WEB_PWA",
                    "app_version": "1.0.0",
                    "daily_wage_vnd": 350_000,
                    "consents": {
                        "contract_scan": True,
                        "shield_monitoring": True,
                        "family_link": True,
                    },
                },
            )
            assert reg.status_code == 201, reg.text
            dev_id = reg.json()["device_id"]

            arm_body = json.dumps(
                {
                    "fiber_key": "default",
                    "trigger_origin": "STATION_3_NOTIF",
                    "amount_bucket_tier": "TIER_10M_30M",
                    "disbursement_at": "2026-12-02T00:00:00Z",
                    "shield_duration_hours": 24,
                    "client_event_id": "local-e2e-arm-001",
                }
            ).encode()
            arm = await c.post(
                "/api/v1/shield/arm",
                content=arm_body,
                headers={
                    "Content-Type": "application/json",
                    **sign(dev_id, "POST", "/api/v1/shield/arm", arm_body),
                },
            )
            assert arm.status_code == 200, arm.text

            pair_body = json.dumps(
                {"guardian_alias": "Con trai", "borrower_display_label": "Mẹ"}
            ).encode()
            pair = await c.post(
                "/api/v1/family/pair-init",
                content=pair_body,
                headers={
                    "Content-Type": "application/json",
                    **sign(dev_id, "POST", "/api/v1/family/pair-init", pair_body),
                },
            )
            assert pair.status_code == 201, pair.text

            triage_body = json.dumps(
                {
                    "transferred_at": "2026-12-02T00:00:00Z",
                    "victim_bank_bin": "970436",
                    "scam_channel": "ZALO_OR_OTT",
                }
            ).encode()
            triage = await c.post(
                "/api/v1/triage/golden-hour-dossier",
                content=triage_body,
                headers={
                    "Content-Type": "application/json",
                    **sign(dev_id, "POST", "/api/v1/triage/golden-hour-dossier", triage_body),
                },
            )
            assert triage.status_code == 200, triage.text

            state = await c.get(
                "/api/v1/journey/state",
                headers=sign(dev_id, "GET", "/api/v1/journey/state", b""),
            )
            assert state.status_code == 200, state.text
            assert state.json()["active_shield"]["armed"] is True
    finally:
        await core_redis.close_redis()

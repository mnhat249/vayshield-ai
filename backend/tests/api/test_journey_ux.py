"""Kiểm thử Phase U1: StateBackend local fallback, Journey BFF, 1-tap sample SSE & quick-calc."""

from __future__ import annotations

import json

import httpx
import pytest

from app.core import redis as core_redis
from app.core.config import AppEnv, Settings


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

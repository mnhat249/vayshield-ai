"""POST /family/send-rescue-card: WS reverse push < 150ms, xếp hàng khi người vay offline."""

from __future__ import annotations

import time
import uuid
from datetime import datetime

import httpx

from app.core.clock import FakeClock
from app.services.realtime.container import RealtimeServices

from ._flows import (
    arm_session,
    borrower_ticket,
    close_socket,
    escalate_body,
    open_socket,
    pair_guardian,
)
from ._helpers import DEVICE_A, DEVICE_B, signed_post, until

CARD = "/api/v1/family/send-rescue-card"


async def _queue_empty(services: RealtimeServices) -> bool:
    return await services.redis.zcard(f"vs:rescue:queue:{DEVICE_A}") == 0


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_rescue_card_delivered_to_live_borrower_under_150ms(
    client: httpx.AsyncClient, services: RealtimeServices, fake_clock: FakeClock
) -> None:
    _, token = await pair_guardian(client, fake_clock)
    b_ws, b_task = await open_socket(services, await borrower_ticket(client, fake_clock, DEVICE_A))
    started = time.perf_counter()
    r = await client.post(CARD, json={"card_type": "STOP_TRANSFER_NOW"}, headers=_auth(token))
    elapsed = time.perf_counter() - started
    assert r.status_code == 202, r.text
    assert elapsed < 0.150
    assert r.json()["delivered_via"] == ["WEBSOCKET"] and r.json()["queued"] is False
    frame = await b_ws.wait_for("EVENT_RESCUE_CARD")
    p = frame["payload"]
    assert p["card_type"] == "STOP_TRANSFER_NOW"
    assert p["guardian_alias"] == "Con trai"
    assert p["tts_script_vi"] and p["message_vi"]
    assert p["rescue_card_id"] == r.json()["rescue_card_id"]
    await close_socket(b_ws, b_task)


async def test_rescue_card_queued_when_borrower_offline_then_flushed_on_connect(
    client: httpx.AsyncClient, services: RealtimeServices, fake_clock: FakeClock
) -> None:
    _, token = await pair_guardian(client, fake_clock)
    r = await client.post(
        CARD,
        json={"card_type": "CALL_ME_NOW", "message_vi": "Mẹ nghe máy nhé"},
        headers=_auth(token),
    )
    assert r.status_code == 202
    assert r.json()["queued"] is True and r.json()["delivered_via"] == []
    b_ws, b_task = await open_socket(services, await borrower_ticket(client, fake_clock, DEVICE_A))
    frame = await b_ws.wait_for("EVENT_RESCUE_CARD")
    assert frame["payload"]["message_vi"] == "Mẹ nghe máy nhé"
    await close_socket(b_ws, b_task)  # chưa ACK → thẻ chưa bị xóa
    fake_clock.advance(1)
    b2, t2 = await open_socket(services, await borrower_ticket(client, fake_clock, DEVICE_A))
    assert "EVENT_RESCUE_CARD" in b2.types()  # phát lại vì chưa CLIENT_RESCUE_CARD_ACK
    b2.client_send("CLIENT_RESCUE_CARD_ACK", {"rescue_card_id": frame["payload"]["rescue_card_id"]})
    await until(lambda: _queue_empty(services))
    await close_socket(b2, t2)
    fake_clock.advance(1)
    b3, t3 = await open_socket(services, await borrower_ticket(client, fake_clock, DEVICE_A))
    assert "EVENT_RESCUE_CARD" not in b3.types()  # đã ACK → không còn
    await close_socket(b3, t3)


async def test_rescue_card_requires_valid_guardian_session(
    client: httpx.AsyncClient, services: RealtimeServices
) -> None:
    body = {"card_type": "CALL_ME_NOW"}
    assert (await client.post(CARD, json=body)).status_code == 401
    assert (await client.post(CARD, json=body, headers=_auth("gst_not_real"))).status_code == 401


async def test_rescue_card_escalation_must_belong_to_guardians_borrower(
    client: httpx.AsyncClient, services: RealtimeServices, fake_clock: FakeClock
) -> None:
    _, token_a = await pair_guardian(client, fake_clock, device=DEVICE_A)
    await pair_guardian(client, fake_clock, device=DEVICE_B)
    sid_b = await arm_session(client, fake_clock, DEVICE_B, event_id="arm-evt-0000000b")
    esc = await signed_post(
        client,
        fake_clock,
        "/api/v1/shield/escalate",
        escalate_body(sid_b, fake_clock, client_event_id="esc-evt-0000000b"),
        DEVICE_B,
    )
    esc_id = esc.json()["escalation_id"]
    r = await client.post(
        CARD, json={"card_type": "CALL_ME_NOW", "escalation_id": esc_id}, headers=_auth(token_a)
    )
    assert r.status_code == 404
    r2 = await client.post(
        CARD,
        json={"card_type": "CALL_ME_NOW", "escalation_id": str(uuid.uuid4())},
        headers=_auth(token_a),
    )
    assert r2.status_code == 404


async def test_s2_ec45_replayed_rescue_card_keeps_original_sent_at(
    client: httpx.AsyncClient, services: RealtimeServices, fake_clock: FakeClock
) -> None:
    """S2-EC45: thẻ phát lại sau khi người vay mất mạng lâu giữ nguyên ``sent_at`` gốc, để client
    (web + Android) nhận ra thẻ cũ > 45 phút và KHÔNG đọc to giữa đêm."""
    _, token = await pair_guardian(client, fake_clock)
    r = await client.post(CARD, json={"card_type": "CALL_ME_NOW"}, headers=_auth(token))
    assert r.status_code == 202 and r.json()["queued"] is True
    original = datetime.fromisoformat(r.json()["sent_at"])
    fake_clock.advance(2 * 3600)
    b_ws, b_task = await open_socket(services, await borrower_ticket(client, fake_clock, DEVICE_A))
    frame = await b_ws.wait_for("EVENT_RESCUE_CARD")
    replayed = datetime.fromisoformat(frame["sent_at"])
    assert replayed == original
    assert (fake_clock.now() - replayed).total_seconds() > 45 * 60
    await close_socket(b_ws, b_task)

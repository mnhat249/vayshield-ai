"""Đo thật "Giải cứu 2 chiều" trên backend local/staging khi máy không có k6.

Cùng kịch bản với ``loadtest/k6_rescue_card.js`` (để giám khảo/CI chạy bằng k6):

1. N cặp (máy người vay ký ECDSA P-256 ↔ người thân ghép đôi bằng mã 6 ký tự), mỗi bên giữ
   1 WebSocket ``/ws/v1/guardian`` (vé 1 lần từ ``GET /api/v1/ws-ticket``).
2. Leo thang: ``POST /shield/arm`` → ``POST /shield/escalate`` → người thân nhận
   ``EVENT_EMERGENCY_ALERT`` và gửi ngay ``CLIENT_ALERT_ACK`` → người vay nhận
   ``EVENT_ESCALATION_ACKNOWLEDGED`` (đo ``ack_latency_ms`` server báo + độ trễ đầu-cuối).
3. Thẻ giải cứu: ``POST /family/send-rescue-card`` → người vay nhận ``EVENT_RESCUE_CARD`` qua WS
   (đo thời gian HTTP 202 và đầu-cuối tới socket người vay), gửi ``CLIENT_RESCUE_CARD_ACK``.

Giới hạn 60 req/phút/thiết bị (``RATE_LIMIT_DEVICE_RPM``) áp cho từng liên kết người thân, nên mỗi
cặp gửi tối đa ~1 thẻ/1,1 giây. Muốn nhiều mẫu hơn: tăng số cặp.

Chạy (máy dev, backend ``APP_ENV=local`` + fakeredis, KHÔNG gửi SMS/Push thật):
    cd backend && uv run python ../loadtest/rescue_probe.py --pairs 8 --cards 40 --escalations 3
Không bao giờ trỏ vào production thật.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import json
import statistics
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx
import websockets
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec


def _pct(values: list[float], p: float) -> float:
    if not values:
        return float("nan")
    s = sorted(values)
    k = max(0, min(len(s) - 1, round(p / 100 * (len(s) - 1))))
    return s[k]


def summarize(name: str, values: list[float]) -> dict[str, Any]:
    if not values:
        return {"metric": name, "n": 0}
    return {
        "metric": name,
        "n": len(values),
        "min": round(min(values), 1),
        "p50": round(_pct(values, 50), 1),
        "p95": round(_pct(values, 95), 1),
        "p99": round(_pct(values, 99), 1),
        "max": round(max(values), 1),
        "mean": round(statistics.fmean(values), 1),
    }


def solve_pow(spki_b64: str, bits: int) -> dict[str, Any]:
    """Hashcash như client thật (registration.py): có PoW → hạn mức đăng ký/IP cao hơn."""
    ts = int(time.time())
    target = 1 << (256 - bits)
    nonce = 0
    while True:
        d = hashlib.sha256(f"{spki_b64}:{ts}:{nonce}".encode()).digest()
        if int.from_bytes(d, "big") < target:
            return {"timestamp": ts, "nonce": str(nonce)}
        nonce += 1


class Device:
    def __init__(self) -> None:
        self.key = ec.generate_private_key(ec.SECP256R1())
        spki = self.key.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )
        self.spki_b64 = base64.b64encode(spki).decode()
        self.device_id: str | None = None

    def sign(self, method: str, path: str, body: bytes) -> str:
        ts = int(time.time())
        canonical = f"{method}\n{path}\n{ts}\n{hashlib.sha256(body).hexdigest()}".encode()
        sig = self.key.sign(canonical, ec.ECDSA(hashes.SHA256()))
        sig_b64 = base64.urlsafe_b64encode(sig).decode().rstrip("=")
        return f"v1;device_id={self.device_id};ts={ts};sig={sig_b64}"


@dataclass
class Metrics:
    rescue_http_ms: list[float] = field(default_factory=list)
    rescue_e2e_ms: list[float] = field(default_factory=list)
    ack_server_ms: list[float] = field(default_factory=list)
    alert_e2e_ms: list[float] = field(default_factory=list)
    ack_roundtrip_ms: list[float] = field(default_factory=list)
    queued: int = 0
    errors: list[str] = field(default_factory=list)


class Pair:
    def __init__(self, base: str, client: httpx.AsyncClient, idx: int, m: Metrics) -> None:
        self.base = base
        self.http = client
        self.idx = idx
        self.m = m
        self.dev = Device()
        self.pow_bits = 18
        self.pumps: list[asyncio.Task[None]] = []
        self.guardian_token = ""
        self.borrower_ws: Any = None
        self.guardian_ws: Any = None
        self.waiters: dict[str, asyncio.Future[tuple[float, dict[str, Any]]]] = {}
        # Frame tới TRƯỚC khi HTTP 202 trả về (server publish trước khi trả lời) → giữ lại ở đây.
        self.arrived: dict[str, tuple[float, dict[str, Any]]] = {}

    async def signed(self, method: str, path: str, payload: Any | None = None) -> httpx.Response:
        body = b"" if payload is None else json.dumps(payload, separators=(",", ":")).encode()
        headers = {"X-VayShield-Device-Signature": self.dev.sign(method, path, body)}
        if payload is not None:
            headers["Content-Type"] = "application/json"
        return await self.http.request(
            method, self.base + path, content=body or None, headers=headers
        )

    async def setup(self) -> None:
        r = await self.http.post(
            self.base + "/api/v1/devices/register",
            json={
                "public_key_spki_b64": self.dev.spki_b64,
                "platform_type": "WEB_PWA",
                "app_version": "rescue-probe",
                "daily_wage_vnd": 350_000,
                "consents": {
                    "contract_scan": True,
                    "shield_monitoring": True,
                    "family_link": True,
                },
                "proof_of_work": solve_pow(self.dev.spki_b64, self.pow_bits),
            },
        )
        r.raise_for_status()
        self.dev.device_id = r.json()["device_id"]
        r = await self.signed(
            "POST",
            "/api/v1/family/pair-init",
            {"guardian_alias": f"Con {self.idx}", "borrower_display_label": "Mẹ"},
        )
        r.raise_for_status()
        code = r.json()["pairing_code"]
        r = await self.http.post(
            self.base + "/api/v1/family/pair-confirm",
            json={
                "pairing_code": code,
                "consent_accepted": True,
                "webpush_subscription": None,
                "fallback_contact": None,
            },
        )
        r.raise_for_status()
        self.guardian_token = r.json()["guardian_session_token"]

        r = await self.signed("GET", "/api/v1/ws-ticket")
        r.raise_for_status()
        self.borrower_ws = await self._connect(r.json())
        r = await self.http.get(
            self.base + "/api/v1/ws-ticket",
            headers={"Authorization": f"Bearer {self.guardian_token}"},
        )
        r.raise_for_status()
        self.guardian_ws = await self._connect(r.json())
        self.pumps = [
            asyncio.create_task(self._pump(self.borrower_ws, "B")),
            asyncio.create_task(self._pump(self.guardian_ws, "G")),
        ]

    async def _connect(self, ticket: dict[str, Any]) -> Any:
        ws_base = self.base.replace("http://", "ws://").replace("https://", "wss://")
        ws = await websockets.connect(f"{ws_base}{ticket['ws_path']}?ticket={ticket['ticket']}")
        hello = json.loads(await ws.recv())
        if hello["type"] != "SERVER_HELLO":
            raise RuntimeError(f"không nhận SERVER_HELLO: {hello}")
        return ws

    def _expect(self, key: str) -> asyncio.Future[tuple[float, dict[str, Any]]]:
        fut: asyncio.Future[tuple[float, dict[str, Any]]] = (
            asyncio.get_running_loop().create_future()
        )
        early = self.arrived.pop(key, None)
        if early is not None:
            fut.set_result(early)
        else:
            self.waiters[key] = fut
        return fut

    def _resolve(self, key: str, frame: dict[str, Any]) -> None:
        hit = (time.perf_counter(), frame)
        fut = self.waiters.pop(key, None)
        if fut is not None and not fut.done():
            fut.set_result(hit)
        elif key != "card:next":
            self.arrived[key] = hit

    async def _pump(self, ws: Any, side: str) -> None:
        async for raw in ws:
            frame = json.loads(raw)
            t, p = frame["type"], frame.get("payload", {})
            if t == "SERVER_PING":
                await ws.send(
                    json.dumps(_client("CLIENT_PONG", {"server_ts_ms": p["server_ts_ms"]}))
                )
            elif side == "G" and t == "EVENT_EMERGENCY_ALERT":
                await ws.send(
                    json.dumps(_client("CLIENT_ALERT_ACK", {"escalation_id": p["escalation_id"]}))
                )
                self._resolve(f"alert:{p['escalation_id']}", frame)
            elif side == "B" and t == "EVENT_ESCALATION_ACKNOWLEDGED":
                self._resolve(f"ack:{p['escalation_id']}", frame)
            elif side == "B" and t == "EVENT_RESCUE_CARD":
                await ws.send(
                    json.dumps(
                        _client(
                            "CLIENT_RESCUE_CARD_ACK",
                            {"rescue_card_id": p["rescue_card_id"]},
                        )
                    )
                )
                self._resolve(f"card:{p['rescue_card_id']}", frame)
                self._resolve("card:next", frame)

    async def escalate_once(self, session_id: str) -> None:
        t0 = time.perf_counter()
        r = await self.signed(
            "POST",
            "/api/v1/shield/escalate",
            {
                "session_id": session_id,
                "reason": "COERCION_DETECTED",
                "hsm_state": "S7_ESCALATED_SCAM_CONFIRMED",
                "detected_axes": ["C7"],
                "client_event_id": f"probe-{uuid.uuid4()}",
                "occurred_at": _now_iso(),
            },
        )
        if r.status_code != 202:
            self.m.errors.append(f"escalate {r.status_code} {r.text[:120]}")
            return
        esc = r.json()["escalation_id"]
        alert_f = self._expect(f"alert:{esc}")
        ack_f = self._expect(f"ack:{esc}")
        try:
            t_alert, _ = await asyncio.wait_for(alert_f, 5)
            t_ack, frame = await asyncio.wait_for(ack_f, 5)
        except TimeoutError:
            self.m.errors.append("escalate: không nhận đủ ALERT/ACK trong 5s")
            return
        self.m.alert_e2e_ms.append((t_alert - t0) * 1000)
        self.m.ack_roundtrip_ms.append((t_ack - t0) * 1000)
        self.m.ack_server_ms.append(float(frame["payload"]["ack_latency_ms"]))

    async def rescue_once(self, record: bool = True) -> None:
        fut = self._expect("card:next")
        t0 = time.perf_counter()
        r = await self.http.post(
            self.base + "/api/v1/family/send-rescue-card",
            json={"card_type": "CALL_ME_NOW", "escalation_id": None},
            headers={"Authorization": f"Bearer {self.guardian_token}"},
        )
        t_http = time.perf_counter()
        if r.status_code != 202:
            self.waiters.pop("card:next", None)
            self.m.errors.append(f"rescue {r.status_code} {r.text[:120]}")
            return
        if record:
            self.m.rescue_http_ms.append((t_http - t0) * 1000)
        if r.json().get("queued"):
            self.m.queued += 1
        try:
            t_ws, _ = await asyncio.wait_for(fut, 5)
            if record:
                self.m.rescue_e2e_ms.append((t_ws - t0) * 1000)
        except TimeoutError:
            self.m.errors.append("rescue: người vay không nhận EVENT_RESCUE_CARD trong 5s")

    async def run(self, cards: int, escalations: int, gap_s: float) -> None:
        r = await self.signed(
            "POST",
            "/api/v1/shield/arm",
            {
                "fiber_key": "default",
                "trigger_origin": "STATION_3_NOTIF",
                "amount_bucket_tier": "TIER_10M_30M",
                "disbursement_at": _now_iso(),
                "shield_duration_hours": 24,
                "client_event_id": f"probe-arm-{uuid.uuid4()}",
            },
        )
        r.raise_for_status()
        session_id = r.json()["session_id"]
        await self.rescue_once(record=False)  # khởi động (JIT/kết nối), không tính vào số đo
        await asyncio.sleep(gap_s)
        for _ in range(escalations):
            await self.escalate_once(session_id)
            await asyncio.sleep(gap_s)
        for _ in range(cards):
            await self.rescue_once()
            await asyncio.sleep(gap_s)

    async def close(self) -> None:
        for ws in (self.borrower_ws, self.guardian_ws):
            if ws is not None:
                await ws.close()


def _client(t: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "type": t,
        "frame_id": str(uuid.uuid4()),
        "sent_at": _now_iso(),
        "payload": payload,
    }


def _now_iso() -> str:
    from datetime import UTC, datetime

    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--pow-bits", type=int, default=18, help="= POW_DIFFICULTY_BITS server")
    ap.add_argument("--pairs", type=int, default=10)
    ap.add_argument("--cards", type=int, default=30, help="số thẻ mỗi cặp")
    ap.add_argument("--escalations", type=int, default=3, help="số lần leo thang mỗi cặp")
    ap.add_argument("--gap", type=float, default=1.1, help="giây giữa 2 lệnh của 1 cặp (< 60 rpm)")
    args = ap.parse_args()

    m = Metrics()
    async with httpx.AsyncClient(timeout=10) as client:
        pairs = [Pair(args.base, client, i, m) for i in range(args.pairs)]
        for p in pairs:
            p.pow_bits = args.pow_bits
        for p in pairs:  # tuần tự: pair-confirm giới hạn 10/phút/IP
            await p.setup()
        t0 = time.perf_counter()
        await asyncio.gather(*(p.run(args.cards, args.escalations, args.gap) for p in pairs))
        wall = time.perf_counter() - t0
        for p in pairs:
            await p.close()

    report = {
        "base": args.base,
        "pairs": args.pairs,
        "wall_s": round(wall, 1),
        "queued_cards": m.queued,
        "errors": m.errors[:10],
        "error_count": len(m.errors),
        "metrics": [
            summarize("send_rescue_card_http_ms", m.rescue_http_ms),
            summarize("rescue_card_e2e_to_borrower_ws_ms", m.rescue_e2e_ms),
            summarize("escalate_to_guardian_alert_ms", m.alert_e2e_ms),
            summarize("ack_latency_ms_server_reported", m.ack_server_ms),
            summarize("escalate_to_borrower_ack_ms", m.ack_roundtrip_ms),
        ],
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())

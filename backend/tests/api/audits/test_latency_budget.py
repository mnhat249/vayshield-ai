"""Ngân sách thời gian Trạm 2 (File 2 §1.3, File 6 §1.2): đo thật trong tiến trình, LLM giả.

- ``/recalculate``: phần kernel (``computed_in_ms``) p95 < 15ms qua 30 lần sửa số liên tiếp.
- SSE 4 ảnh: toàn bộ 5 pha < 3.5s khi LLM trả ngay → phần việc của máy chủ (nén, che PII,
  VietQR, kernel, lưu) không ăn hết ngân sách. Độ trễ Gemini thật KHÔNG được đo ở đây.
In số đo ra stdout (``pytest -s``) để ghi vào báo cáo.
"""

from __future__ import annotations

import statistics
import time
from typing import Any

import httpx

from app.core.clock import FakeClock
from tests.api.shield._helpers import signed_post

from ._helpers import STREAM, image_part, jpeg, meta, parse_sse, phases, signed_multipart

SSE_BUDGET_S = 3.5
RECALC_KERNEL_BUDGET_MS = 15.0


async def test_sse_four_images_and_recalculate_within_budget(
    env: Any, client: httpx.AsyncClient, fake_clock: FakeClock
) -> None:
    t0 = time.perf_counter()
    resp = await signed_multipart(
        client,
        fake_clock,
        STREAM,
        files=[image_part(jpeg(), f"{i}.jpg") for i in range(4)],
        data={"metadata_json": meta()},
    )
    sse_s = time.perf_counter() - t0
    assert resp.status_code == 200, resp.text
    frames = parse_sse(resp.text)
    assert phases(frames)[-1] == "audit.legal_explained"
    audit_id = str(frames[0]["data"]["audit_id"])

    kernel_ms: list[float] = []
    wall_ms: list[float] = []
    for i in range(30):
        fake_clock.advance(1)
        body = {
            "net_disbursed_vnd": 8_000_000 + i * 10_000,
            "total_repayment_vnd": 12_000_000,
            "tenure_days": 30,
            "edited_fields": ["net_disbursed_vnd"],
        }
        t1 = time.perf_counter()
        r = await signed_post(client, fake_clock, f"/api/v1/audits/{audit_id}/recalculate", body)
        wall_ms.append((time.perf_counter() - t1) * 1000)
        assert r.status_code == 200, r.text
        kernel_ms.append(float(r.json()["computed_in_ms"]))

    p95_kernel = statistics.quantiles(kernel_ms, n=20)[-1]
    print(
        f"\n[latency] SSE 4 images (fake LLM): {sse_s * 1000:.0f}ms | "
        f"/recalculate kernel p50={statistics.median(kernel_ms):.2f}ms p95={p95_kernel:.2f}ms | "
        f"HTTP round-trip p50={statistics.median(wall_ms):.1f}ms max={max(wall_ms):.1f}ms"
    )
    assert sse_s < SSE_BUDGET_S
    assert p95_kernel < RECALC_KERNEL_BUDGET_MS

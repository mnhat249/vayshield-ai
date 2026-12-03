"""T07 — đổi contract có người duyệt.

B3: ``audit.fields_extracted`` mang thêm ``total_repayment_vnd`` + ``tenure_days``
(tuỳ chọn, null khi không biết — không bịa) để thẻ kết quả điền sẵn số THẬT và vẽ được
biểu đồ xoáy nợ.
B12: ``opsMuleClusters`` / ``opsSimoDossier`` trả 503 khi DB chưa cấu hình → phải khai
trong contract.
"""

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from app.api.routes.journey import _SAMPLES
from app.core import mocks
from app.core.schemas.sse import AuditFieldsExtracted
from app.services.audit_pipeline.facts import LoanFacts, RegimeFact
from app.services.audit_pipeline.stream import _fields_event, repayment_summary


def _sse_events(text: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    cur = ""
    for line in text.splitlines():
        if line.startswith("event: "):
            cur = line.removeprefix("event: ").strip()
        elif line.startswith("data: ") and cur:
            events.append((cur, json.loads(line.removeprefix("data: "))))
            cur = ""
    return events


# ---------------------------------------------------------------- B3: hàm thuần ---


def test_b3_repayment_summary_from_regimes_sums_every_period() -> None:
    facts = LoanFacts(
        nominal_principal_vnd=20_000_000,
        regimes=(
            RegimeFact(period_count=3, period_interval_days=30, amount_per_period_vnd=1_000_000),
            RegimeFact(period_count=9, period_interval_days=30, amount_per_period_vnd=2_500_000),
        ),
    )
    assert repayment_summary(facts) == (3_000_000 + 22_500_000, 360)


def test_b3_repayment_summary_prefers_regimes_like_kernel() -> None:
    """Hạt nhân ``compute._flows_for`` ưu tiên regimes → số hiển thị phải cùng nguồn với APR."""
    facts = LoanFacts(
        nominal_principal_vnd=10_000_000,
        total_repayment_vnd=99_000_000,
        tenure_days=7,
        regimes=(
            RegimeFact(period_count=2, period_interval_days=15, amount_per_period_vnd=6_000_000),
        ),
    )
    assert repayment_summary(facts) == (12_000_000, 30)


def test_b3_repayment_summary_bullet_uses_stated_numbers() -> None:
    facts = LoanFacts(total_repayment_vnd=10_800_000, tenure_days=14)
    assert repayment_summary(facts) == (10_800_000, 14)


@pytest.mark.parametrize(
    ("total", "days", "expected"),
    [
        (None, None, (None, None)),
        (10_000_000, None, (10_000_000, None)),
        (None, 30, (None, 30)),
        (0, 0, (None, None)),
        (-5, -1, (None, None)),
    ],
)
def test_b3_repayment_summary_unknown_is_null_not_invented(
    total: int | None, days: int | None, expected: tuple[int | None, int | None]
) -> None:
    assert repayment_summary(LoanFacts(total_repayment_vnd=total, tenure_days=days)) == expected


def test_b3_photo_stream_fields_event_carries_numbers_or_null() -> None:
    with_numbers = _fields_event(LoanFacts(total_repayment_vnd=5_500_000, tenure_days=30))
    assert with_numbers.total_repayment_vnd == 5_500_000
    assert with_numbers.tenure_days == 30
    empty = _fields_event(LoanFacts())
    assert empty.total_repayment_vnd is None
    assert empty.tenure_days is None
    dumped = empty.model_dump(mode="json")
    assert dumped["total_repayment_vnd"] is None
    assert dumped["tenure_days"] is None


def test_b3_schema_rejects_zero_tenure_and_negative_total() -> None:
    base: dict[str, Any] = {"upfront_fee_demanded": False, "confidence": 1}
    with pytest.raises(ValidationError):
        AuditFieldsExtracted(**base, tenure_days=0)
    with pytest.raises(ValidationError):
        AuditFieldsExtracted(**base, total_repayment_vnd=-1)
    # Hai field là tuỳ chọn: payload cũ (không có field) vẫn hợp lệ — tương thích ngược.
    assert AuditFieldsExtracted(**base).tenure_days is None


def test_b3_sandbox_mock_advance_fee_has_no_repayment_numbers() -> None:
    """Mock là ca lừa phí trước (không có lịch trả) → null, không bịa."""
    assert mocks.SSE_FIELDS.total_repayment_vnd is None
    assert mocks.SSE_FIELDS.tenure_days is None


# ---------------------------------------------------------- B3: try-sample thật ---

_EXPECTED_SAMPLE_NUMBERS = {
    "loan_shark_35pct": (10_800_000, 14),
    "fake_fe_credit_qr": (34_200_000, 365),
    "clean_bank_loan": (12 * 1_795_000, 12 * 30),  # 21.540.000 đ / 360 ngày
}


def test_b3_expected_table_covers_every_builtin_sample() -> None:
    assert set(_EXPECTED_SAMPLE_NUMBERS) == set(_SAMPLES)


@pytest.mark.parametrize(("sample_id", "expected"), sorted(_EXPECTED_SAMPLE_NUMBERS.items()))
async def test_b3_try_sample_emits_total_repayment_and_tenure(
    client: httpx.AsyncClient, sample_id: str, expected: tuple[int, int]
) -> None:
    resp = await client.post(
        f"/api/v1/journey/try-sample/{sample_id}", json={"daily_wage_vnd": 350_000}
    )
    assert resp.status_code == 200
    fields = dict(_sse_events(resp.text))["audit.fields_extracted"]
    assert (fields["total_repayment_vnd"], fields["tenure_days"]) == expected
    assert isinstance(fields["total_repayment_vnd"], int)
    assert isinstance(fields["tenure_days"], int)


# --------------------------------------------------------------------- B12 ---


@pytest.mark.parametrize(
    ("path", "operation_id"),
    [
        ("/api/v1/ops/mule-clusters", "opsMuleClusters"),
        ("/api/v1/ops/simo-dossier", "opsSimoDossier"),
    ],
)
def test_b12_ops_db_backed_routes_declare_503(path: str, operation_id: str) -> None:
    from app.main import create_app

    spec = create_app().openapi()
    op = spec["paths"][path]["get"]
    assert op["operationId"] == operation_id
    assert "503" in op["responses"], (
        f"{operation_id} trả 503 khi DB chưa cấu hình nhưng contract không khai"
    )
    ref = json.dumps(op["responses"]["503"])
    assert "Problem" in ref or "Error" in ref  # cùng schema lỗi chuẩn với các route khác

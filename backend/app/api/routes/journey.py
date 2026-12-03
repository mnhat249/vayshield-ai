"""Lớp điều phối hành trình BFF (Backend-for-Frontend) tối ưu cho người mới dùng app.

- ``GET /api/v1/journey/bootstrap``: 1 lệnh trả chế độ hoạt động + 3 mẫu thực tế 1 chạm.
- ``GET /api/v1/journey/state``: khôi phục Khiên 24h & Người thân đã ghép sau khi tải lại trang.
- ``POST /api/v1/journey/try-sample/{sample_id}``: chạy luồng SSE 5 pha THẬT qua hạt nhân toán
  tài chính ``app.finance`` & ``VerdictMatrix`` trong < 300ms không cần bật Sandbox hay Gemini key.
- ``POST /api/v1/journey/quick-calculate``: tính nhanh lãi thật 0-LLM từ 3 con số nhập tay.
"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.core import redis as core_redis
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_uuid7
from app.core.openapi import error_responses
from app.core.schemas.common import TriggerOrigin, VerdictSummary
from app.core.schemas.journey import (
    ActiveShieldSnapshot,
    JourneyBootstrapResponse,
    JourneyStateResponse,
    LinkedGuardianSnapshot,
    QuickCalculateRequest,
    QuickSampleCard,
    TrySampleRequest,
)
from app.core.schemas.sse import (
    AuditFieldsExtracted,
    AuditLegalExplained,
    AuditSanitized,
    AuditVietqrDecoded,
)
from app.core.sse import SSE_HEADERS, SSE_MEDIA_TYPE, format_sse
from app.services.audit_pipeline.compute import assess
from app.services.audit_pipeline.container import Audit, build_local_seed_registry
from app.services.audit_pipeline.facts import FeeFact, LoanFacts, RegimeFact
from app.services.audit_pipeline.ports import SeedLegalExplainer
from app.services.audit_pipeline.records import build_record
from app.services.audit_pipeline.stream import repayment_summary
from app.services.realtime.container import BorrowerCaller, Services
from app.services.realtime.models import BorrowerPrincipal
from app.shield_state.keys import shield_state_key

router = APIRouter(prefix="/api/v1/journey", tags=["journey-ux"])


@dataclass(frozen=True, slots=True)
class _BuiltInSample:
    card: QuickSampleCard
    facts: LoanFacts
    vietqr: AuditVietqrDecoded


_SAMPLES: Final[dict[str, _BuiltInSample]] = {
    "loan_shark_35pct": _BuiltInSample(
        card=QuickSampleCard(
            sample_id="loan_shark_35pct",
            badge_vi="Bẫy cắt phế 35%",
            tone="red",
            title_vi="App vay nhanh cắt phế trước 3,5 triệu",
            subtitle_vi=(
                "Vay danh nghĩa 10 triệu, thực nhận 6,5 triệu, phải trả 10,8 triệu sau 14 ngày."
            ),
            highlight_metric_vi="Lãi thật > 1.700%/năm",
            claimed_lender="VayNhanh 24/7 Pro",
        ),
        facts=LoanFacts(
            claimed_lender_name="VayNhanh 24/7 Pro",
            nominal_principal_vnd=10_000_000,
            net_disbursed_vnd=6_500_000,
            total_repayment_vnd=10_800_000,
            tenure_days=14,
            fees=(
                FeeFact(
                    label="Phí dịch vụ & thẩm định trừ trước",
                    amount_vnd=3_500_000,
                    mandatory=True,
                ),
            ),
            stated_annual_rate=0.18,
            confidence=0.98,
        ),
        vietqr=AuditVietqrDecoded(found=False),
    ),
    "fake_fe_credit_qr": _BuiltInSample(
        card=QuickSampleCard(
            sample_id="fake_fe_credit_qr",
            badge_vi="Lừa đảo phí mở băng",
            tone="red",
            title_vi="Mạo danh FE Credit đòi chuyển 1,5 triệu mở khóa",
            subtitle_vi=(
                "Gửi biên lai báo 'sai số tài khoản bị đóng băng' và yêu cầu quét QR cá nhân."
            ),
            highlight_metric_vi="APR = ∞ · Chặn tuyệt đối",
            claimed_lender="FE Credit Hỗ Trợ Giải Ngân",
        ),
        facts=LoanFacts(
            claimed_lender_name="FE Credit Hỗ Trợ Giải Ngân",
            nominal_principal_vnd=30_000_000,
            net_disbursed_vnd=30_000_000,
            total_repayment_vnd=34_200_000,
            tenure_days=365,
            upfront_demanded=True,
            upfront_amount_vnd=1_500_000,
            upfront_reason="Phí xác minh mở băng khoản vay do sai 1 chữ số tài khoản",
            fake_frozen_receipt=True,
            beneficiary_is_personal=True,
            confidence=0.99,
        ),
        vietqr=AuditVietqrDecoded(
            found=True,
            bank_bin="970422",
            masked_account="****4821",
            mule_quorum_hit=True,
            preset_amount_vnd=1_500_000,
        ),
    ),
    "clean_bank_loan": _BuiltInSample(
        card=QuickSampleCard(
            sample_id="clean_bank_loan",
            badge_vi="Hợp đồng minh bạch",
            tone="green",
            title_vi="Vay tiêu dùng Vietcombank rõ ràng",
            subtitle_vi=(
                "Vay 20 triệu nhận đủ 20 triệu, trả góp 12 tháng, lãi công bố khớp thực tế."
            ),
            highlight_metric_vi="Lãi ~14%/năm · Đã cấp phép",
            claimed_lender="Vietcombank",
        ),
        facts=LoanFacts(
            claimed_lender_name="Vietcombank",
            claimed_company_legal_name="Ngân hàng TMCP Ngoại thương Việt Nam",
            nominal_principal_vnd=20_000_000,
            net_disbursed_vnd=20_000_000,
            regimes=(
                RegimeFact(
                    period_count=12,
                    period_interval_days=30,
                    amount_per_period_vnd=1_795_000,
                ),
            ),
            stated_annual_rate=0.14,
            apk_signature_ok=True,
            package_name="com.VCB",
            beneficiary_is_personal=False,
            confidence=0.99,
        ),
        vietqr=AuditVietqrDecoded(found=False),
    ),
}

_SAMPLE_SSE_DOC: Final[dict[int | str, dict[str, Any]]] = {
    200: {
        "description": "Luồng SSE 5 pha chạy thật trên mẫu hợp đồng chuẩn (0 LLM, < 300ms).",
        "content": {"text/event-stream": {"schema": {"type": "string"}}},
        "headers": {
            "X-Accel-Buffering": {"schema": {"type": "string", "enum": ["no"]}},
            "Cache-Control": {"schema": {"type": "string", "enum": ["no-cache, no-transform"]}},
        },
    }
}


@router.get(
    "/bootstrap",
    operation_id="journeyBootstrap",
    response_model=JourneyBootstrapResponse,
    responses=error_responses(),
    summary="Khởi động nhanh không gian người mới (chế độ hệ thống + 3 mẫu thực tế 1 chạm)",
)
async def bootstrap_journey(audit_services: Audit) -> JourneyBootstrapResponse:
    core_redis.init_redis(audit_services.settings)
    has_gemini = audit_services.pipeline is not None
    return JourneyBootstrapResponse(
        storage_mode=core_redis.storage_mode(),
        vision_mode="gemini" if has_gemini else "deterministic_local",
        server_ready=True,
        quick_samples=[item.card for item in _SAMPLES.values()],
    )


@router.get(
    "/state",
    operation_id="journeyState",
    response_model=JourneyStateResponse,
    responses=error_responses(401),
    summary="Khôi phục trạng thái Khiên 24h & Người thân đã ghép cho thiết bị hiện tại",
)
async def get_journey_state(who: BorrowerCaller, services: Services) -> JourneyStateResponse:
    active_shield = ActiveShieldSnapshot()
    try:
        key = shield_state_key(str(who.device_id))
        raw = await services.redis.hgetall(key)
        if raw:
            state_str = str(raw.get("state", "S0_IDLE"))
            expires_ms_raw = raw.get("expires_at_ms") or raw.get("window_expires_ms")
            expires_at: datetime | None = None
            if expires_ms_raw:
                try:
                    expires_at = datetime.fromtimestamp(int(expires_ms_raw) / 1000, tz=UTC)
                except ValueError:
                    expires_at = None
            active_shield = ActiveShieldSnapshot(
                armed=state_str != "S0_IDLE",
                hsm_state=state_str,
                fiber_key=str(raw.get("fiber_key") or "default"),
                expires_at=expires_at,
            )
    except Exception:
        active_shield = ActiveShieldSnapshot()

    linked_guardian = LinkedGuardianSnapshot()
    try:
        links = await services.repo.list_live_for_device(who.device_id)
        if links:
            first = links[0]
            linked_guardian = LinkedGuardianSnapshot(
                linked=True,
                guardian_alias=first.guardian_alias,
                link_id=first.link_id,
            )
    except Exception:
        linked_guardian = LinkedGuardianSnapshot()

    return JourneyStateResponse(
        device_id=who.device_id,
        storage_mode=core_redis.storage_mode(),
        active_shield=active_shield,
        linked_guardian=linked_guardian,
    )


@router.post(
    "/try-sample/{sample_id}",
    operation_id="journeyTrySample",
    response_class=StreamingResponse,
    responses={**_SAMPLE_SSE_DOC, **error_responses(404)},
    summary="Chạy thử mẫu hợp đồng thực tế qua hạt nhân toán tài chính thật (SSE 5 pha, < 300ms)",
)
async def try_sample_audit(
    sample_id: str,
    audit_services: Audit,
    body: TrySampleRequest | None = None,
) -> StreamingResponse:
    sample = _SAMPLES.get(sample_id)
    if sample is None:
        raise AppError(
            ErrorCode.NOT_FOUND,
            404,
            f"Không tìm thấy mẫu hợp đồng '{sample_id}'.",
        )
    req = body or TrySampleRequest()
    audit_id = new_uuid7()
    registry = audit_services.registry if audit_services.loaded else build_local_seed_registry()
    legal_explainer = audit_services.legal if audit_services.loaded else SeedLegalExplainer()

    async def _stream() -> AsyncGenerator[str, None]:
        started = audit_services.clock.monotonic()
        yield format_sse(
            "audit.sanitized",
            AuditSanitized(
                audit_id=audit_id,
                image_count=1,
                blur_ok=True,
                elapsed_ms=25,
            ),
        )
        await asyncio.sleep(0.05)

        yield format_sse("audit.vietqr_decoded", sample.vietqr)
        await asyncio.sleep(0.05)

        facts = sample.facts
        total_repayment_vnd, tenure_days = repayment_summary(facts)
        yield format_sse(
            "audit.fields_extracted",
            AuditFieldsExtracted(
                claimed_lender=facts.claimed_lender_name,
                nominal_principal_vnd=facts.nominal_principal_vnd,
                net_disbursed_vnd=facts.net_disbursed_vnd,
                upfront_fee_demanded=facts.upfront_demanded,
                upfront_fee_amount_vnd=facts.upfront_amount_vnd,
                upfront_reason=facts.upfront_reason,
                confidence=facts.confidence,
                total_repayment_vnd=total_repayment_vnd,
                tenure_days=tenure_days,
            ),
        )
        await asyncio.sleep(0.05)

        assessment = assess(facts, registry, daily_wage_vnd=req.daily_wage_vnd)
        verdict_event = assessment.verdict.to_audit_verdict_computed()
        if assessment.contradiction_codes:
            verdict_event = verdict_event.model_copy(
                update={"contradictions": list(assessment.contradiction_codes)}
            )
        yield format_sse("audit.verdict_computed", verdict_event)

        cited = await legal_explainer.cited_clauses(assessment.verdict.verdict_code.value)
        if not cited:
            cited = await SeedLegalExplainer().cited_clauses(assessment.verdict.verdict_code.value)

        total_ms = max(80, int((audit_services.clock.monotonic() - started) * 1000))
        demo_principal = BorrowerPrincipal(device_id=new_uuid7(), sandbox_namespace="sample_try")
        record = build_record(
            audit_id=audit_id,
            principal=demo_principal,
            fiber_key="sample",
            origin=TriggerOrigin.SANDBOX_SIM,
            image_count=1,
            facts=facts,
            assessment=assessment,
            wage_vnd=req.daily_wage_vnd,
            qr_found=sample.vietqr.found,
            cited=tuple(c.code for c in cited),
            latency_ms=total_ms,
            model_tier="deterministic_sample",
        )
        with contextlib.suppress(Exception):
            await audit_services.audits.save(record)

        yield format_sse(
            "audit.legal_explained",
            AuditLegalExplained(
                headline_vi=assessment.verdict.headline_vi,
                cited_clauses=list(cited),
                tts_voice_script=assessment.verdict.tts_script,
            ),
        )

    return StreamingResponse(_stream(), media_type=SSE_MEDIA_TYPE, headers=SSE_HEADERS)


@router.post(
    "/quick-calculate",
    operation_id="journeyQuickCalculate",
    response_model=VerdictSummary,
    responses=error_responses(422),
    summary="Tính nhanh lãi suất thật & phán quyết 0-LLM từ 3 con số người mới nhập tay (< 20ms)",
)
async def quick_calculate(body: QuickCalculateRequest, audit_services: Audit) -> VerdictSummary:
    registry = audit_services.registry if audit_services.loaded else build_local_seed_registry()
    facts = LoanFacts(
        claimed_lender_name=body.claimed_lender_name,
        nominal_principal_vnd=body.nominal_principal_vnd,
        net_disbursed_vnd=body.net_disbursed_vnd,
        total_repayment_vnd=body.total_repayment_vnd,
        tenure_days=body.tenure_days,
        upfront_demanded=body.upfront_fee_demanded,
        upfront_amount_vnd=body.upfront_fee_amount_vnd,
        confidence=1.0,
    )
    assessment = assess(facts, registry, daily_wage_vnd=body.daily_wage_vnd)
    cited = await SeedLegalExplainer().cited_clauses(assessment.verdict.verdict_code.value)
    return assessment.to_summary(cited)

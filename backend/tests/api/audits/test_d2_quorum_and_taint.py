"""Kiểm thử D2 & D3-Deception: Pre-SIMO Quorum Fusion, Prompt Injection Taint & Hệ số Đánh lừa."""

from __future__ import annotations

from app.core.verdict_codes import VerdictCode
from app.services.audit_pipeline.compute import assess
from app.services.audit_pipeline.facts import LoanFacts, RegimeFact
from app.verdict import InMemoryLenderRegistry
from app.verdict.messages import Contradiction


def test_d2_pre_simo_mule_quorum_upgrades_incomplete_doc_to_red() -> None:
    """Ảnh thiếu trang (AMBER) nhưng chứa VietQR trùng Mule Quorum -> bắt buộc V_RED_ADVANCE_FEE."""
    reg = InMemoryLenderRegistry(())
    facts = LoanFacts(
        claimed_lender_name="App Vay Lạ",
        nominal_principal_vnd=10_000_000,
        missing_critical_page=True,
        qr_mule_quorum_hit=True,
    )
    res = assess(facts, reg)
    assert res.verdict.verdict_code is VerdictCode.V_RED_ADVANCE_FEE
    assert Contradiction.MULE_QUORUM_HIT in res.verdict.contradictions
    assert "MULE_QUORUM_HIT" in res.contradiction_codes

    # Phải bảo toàn cờ qua to_json/from_json và sau khi người dùng /recalculate số mới!
    restored = LoanFacts.from_json(facts.to_json())
    assert restored.qr_mule_quorum_hit is True
    edited = restored.with_user_numbers(
        nominal_principal_vnd=10_000_000,
        net_disbursed_vnd=10_000_000,
        total_repayment_vnd=10_500_000,
        tenure_days=365,
        regimes=(),
        deducted_fees_vnd=0,
        upfront_fee_amount_vnd=0,
    )
    after = assess(edited, reg)
    assert after.verdict.verdict_code is VerdictCode.V_RED_ADVANCE_FEE
    assert Contradiction.MULE_QUORUM_HIT in after.verdict.contradictions


def test_d2_prompt_injection_taint_never_downgrades_usury_or_alters_apr() -> None:
    """Cờ PROMPT_INJECTION_SUSPECTED chỉ thêm cảnh báo, không hạ nhãn ĐỎ hay làm đổi APR."""
    reg = InMemoryLenderRegistry(())
    base = LoanFacts(
        claimed_lender_name="Vay Nhanh 24h",
        nominal_principal_vnd=10_000_000,
        net_disbursed_vnd=7_000_000,
        regimes=(RegimeFact(1, 30, 10_000_000),),
    )
    clean_res = assess(base, reg)
    tainted_res = assess(
        LoanFacts.from_json({**base.to_json(), "prov": {**base.to_json()["prov"], "inj": True}}),
        reg,
    )
    assert clean_res.verdict.verdict_code is VerdictCode.V_RED_CRIMINAL_USURY
    assert tainted_res.verdict.verdict_code is VerdictCode.V_RED_CRIMINAL_USURY
    assert tainted_res.verdict.apr_vn_365 == clean_res.verdict.apr_vn_365
    assert Contradiction.PROMPT_INJECTION_SUSPECTED in tainted_res.verdict.contradictions


def test_d3_deception_multiplier_surfaces_when_actual_exceeds_stated_by_2x() -> None:
    """Lãi quảng cáo 12%/năm nhưng thực tế > 300%/năm -> hiển thị rõ hệ số gấp bao nhiêu lần."""
    reg = InMemoryLenderRegistry(())
    facts = LoanFacts(
        claimed_lender_name="Tia Chớp",
        nominal_principal_vnd=10_000_000,
        net_disbursed_vnd=10_000_000,
        stated_annual_rate=0.12,
        regimes=(RegimeFact(50, 1, 250_000),),
    )
    res = assess(facts, reg)
    assert Contradiction.STATED_RATE_CONTRADICTION in res.verdict.contradictions
    assert any("cao gấp" in r and "lần mức quảng cáo" in r for r in res.verdict.reasons_vi)

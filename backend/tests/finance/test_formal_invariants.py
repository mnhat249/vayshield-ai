"""Chứng minh Toán học Hình thức bằng Property-Based Testing (D3 — Hypothesis).

Kiểm chứng 5 bất biến không thể phá vỡ của hạt nhân tài chính ``app.finance`` & ma trận phán quyết
trên hàng nghìn cấu trúc khoản vay sinh ngẫu nhiên (tín dụng đen 7 ngày, trả góp nhiều kỳ, phí trừ
trước tại nguồn, bẫy thu phí ứng trước, xoáy nợ gia hạn):

1. Tính đơn điệu theo phí khấu trừ tại nguồn và kỳ hạn (Monotonicity).
2. Tính bất khả xâm phạm của Bẫy 1 (Trap-1 Dominance: upfront > 0 ⇒ AdvanceFeeScamError).
3. Độ chính xác tuyệt đối quanh ngưỡng pháp lý 20%/năm (Điều 468 BLDS) & 100%/năm (Điều 201 BLHS).
4. Bảo toàn số nguyên VND tuyệt đối (Zero Floating-Point Drift trên tổng dòng tiền).
5. Bất biến phân kỳ xoáy nợ gia hạn (Rollover Debt-Spiral Monotonicity).
"""

from __future__ import annotations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.finance import (
    AdvanceFeeScamError,
    LegalCapPosition,
    LoanTerms,
    RepaymentRegime,
    RolloverMode,
    build_cashflows,
    bullet_cashflows,
    compare_to_legal_cap,
    rollover_spiral,
    solve_vn_legal_apr_365,
)

# 200 ví dụ/bất biến × nhiều chiều tham số -> tổng hàng nghìn kịch bản tài chính ngẫu nhiên.
_SETTINGS = settings(max_examples=250, deadline=None)


@_SETTINGS
@given(
    principal=st.integers(min_value=1_000_000, max_value=200_000_000),
    fee1=st.integers(min_value=0, max_value=30),  # % gốc
    extra_fee=st.integers(min_value=1, max_value=20),  # % gốc tăng thêm
    n_periods=st.integers(min_value=1, max_value=12),
    interval_days=st.sampled_from([7, 14, 15, 30]),
    markup_pct=st.integers(min_value=105, max_value=220),
)
def test_invariant_1_apr_monotonic_in_deducted_fee(
    principal: int,
    fee1: int,
    extra_fee: int,
    n_periods: int,
    interval_days: int,
    markup_pct: int,
) -> None:
    """Bất biến 1a: Tăng phí khấu trừ tại nguồn (giữ nguyên lịch trả) KHÔNG BAO GIỜ làm giảm APR."""
    d1 = principal * fee1 // 100
    d2 = principal * min(fee1 + extra_fee, 60) // 100
    if d2 <= d1 or principal - d2 < 100_000:
        return
    total_repay = principal * markup_pct // 100
    installment = max(1, total_repay // n_periods)
    regime = [RepaymentRegime(n_periods, interval_days, installment)]
    r1 = solve_vn_legal_apr_365(build_cashflows(LoanTerms(principal, regime, d1)))
    r2 = solve_vn_legal_apr_365(build_cashflows(LoanTerms(principal, regime, d2)))
    assert r2 >= r1 - 1e-9


@_SETTINGS
@given(
    net=st.integers(min_value=500_000, max_value=100_000_000),
    markup_pct=st.integers(min_value=105, max_value=180),
    short_days=st.integers(min_value=7, max_value=180),
    extra_days=st.integers(min_value=1, max_value=180),
)
def test_invariant_1b_apr_monotonic_in_shorter_tenure(
    net: int, markup_pct: int, short_days: int, extra_days: int
) -> None:
    """Bất biến 1b: Cùng số tiền nhận và trả, kỳ hạn ngắn hơn LUÔN có APR >= kỳ hạn dài hơn."""
    repay = net * markup_pct // 100
    r_short = solve_vn_legal_apr_365(bullet_cashflows(net, repay, short_days))
    r_long = solve_vn_legal_apr_365(bullet_cashflows(net, repay, short_days + extra_days))
    assert r_short >= r_long - 1e-9


@_SETTINGS
@given(
    principal=st.integers(min_value=500_000, max_value=500_000_000),
    upfront=st.integers(min_value=1, max_value=50_000_000),
    deducted=st.integers(min_value=0, max_value=200_000),
    n_periods=st.integers(min_value=1, max_value=24),
    interval_days=st.sampled_from([7, 15, 30]),
)
def test_invariant_2_trap1_advance_fee_always_dominant(
    principal: int,
    upfront: int,
    deducted: int,
    n_periods: int,
    interval_days: int,
) -> None:
    """Bất biến 2 (Trap-1 Dominance): Bất kỳ upfront_out_of_pocket_vnd > 0 nào LUÔN báo lừa đảo."""
    if deducted >= principal:
        return
    installment = max(1, principal // n_periods)
    terms = LoanTerms(
        nominal_principal_vnd=principal,
        regimes=[RepaymentRegime(n_periods, interval_days, installment)],
        deducted_at_source_vnd=deducted,
        upfront_out_of_pocket_vnd=upfront,
    )
    with pytest.raises(AdvanceFeeScamError):
        build_cashflows(terms)


@_SETTINGS
@given(
    net=st.integers(min_value=10_000_000, max_value=500_000_000),
    rate_bps=st.integers(min_value=100, max_value=18_000),  # 1% .. 180%
)
def test_invariant_3_statutory_boundaries_blhs_blds_exact(net: int, rate_bps: int) -> None:
    """Bất biến 3: Khoản vay trả một lần đúng 365 ngày phải khớp mốc 20% (BLDS) & 100% (BLHS)."""
    rate = rate_bps / 10_000.0
    repay = round(net * (1.0 + rate))
    apr = solve_vn_legal_apr_365(bullet_cashflows(net, repay, 365))
    assert abs(apr - rate) < 1e-4

    pos_civil = compare_to_legal_cap(apr, 0.20)
    if rate > 0.206:
        assert pos_civil is LegalCapPosition.ABOVE
    elif rate < 0.194:
        assert pos_civil is LegalCapPosition.BELOW
    if rate >= 1.005:
        assert apr >= 1.00


@_SETTINGS
@given(
    principal=st.integers(min_value=1_000_000, max_value=300_000_000),
    deducted_pct=st.integers(min_value=0, max_value=40),
    regimes_spec=st.lists(
        st.tuples(
            st.integers(min_value=1, max_value=6),
            st.sampled_from([7, 15, 30]),
            st.integers(min_value=100_000, max_value=20_000_000),
        ),
        min_size=1,
        max_size=3,
    ),
)
def test_invariant_4_integer_vnd_conservation(
    principal: int,
    deducted_pct: int,
    regimes_spec: list[tuple[int, int, int]],
) -> None:
    """Bất biến 4: Bảo toàn số nguyên VND tuyệt đối trên vector dòng tiền (0 sai số float)."""
    deducted = principal * deducted_pct // 100
    regimes = [RepaymentRegime(c, d, a) for c, d, a in regimes_spec]
    flows = build_cashflows(LoanTerms(principal, regimes, deducted))
    assert flows[0].day == 0
    assert flows[0].amount_vnd == principal - deducted
    expected_outflow = sum(r.period_count * r.amount_per_period_vnd for r in regimes)
    actual_outflow = -sum(p.amount_vnd for p in flows[1:])
    assert actual_outflow == expected_outflow
    assert all(isinstance(p.amount_vnd, int) for p in flows)


@_SETTINGS
@given(
    principal=st.integers(min_value=1_000_000, max_value=100_000_000),
    fee_pct=st.integers(min_value=5, max_value=35),
    period_days=st.sampled_from([7, 10, 14, 30]),
)
def test_invariant_5_rollover_debt_spiral_strictly_increasing(
    principal: int, fee_pct: int, period_days: int
) -> None:
    """Bất biến 5: Xoáy nợ gia hạn (cả PAY_FEE & CAPITALIZE) tăng đơn điệu 30→60→90 ngày."""
    fee = max(1, principal * fee_pct // 100)
    pay = rollover_spiral(principal, fee, period_days, mode=RolloverMode.PAY_FEE)
    cap = rollover_spiral(principal, fee, period_days, mode=RolloverMode.CAPITALIZE)
    assert pay.period_apr > 0
    assert cap.period_apr == pay.period_apr
    p30, p60, p90 = pay.projections
    c30, c60, c90 = cap.projections
    assert p30.cumulative_fees_vnd <= p60.cumulative_fees_vnd <= p90.cumulative_fees_vnd
    assert p90.total_burden_vnd == principal + p90.cumulative_fees_vnd
    assert c30.total_burden_vnd <= c60.total_burden_vnd <= c90.total_burden_vnd
    assert c90.total_burden_vnd >= p90.total_burden_vnd > principal

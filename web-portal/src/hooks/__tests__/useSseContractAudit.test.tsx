/**
 * T06a / B5 — kết quả voice phải giữ normalized_terms làm fields cho thẻ kết quả.
 */
import { act, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VerdictReceiptCard } from "@/features/audit/verdict-receipt-card";
import type { VerdictSummary } from "@/lib/sse-types";
import { useSseContractAudit } from "../useSseContractAudit";

vi.mock("@/components/craft/number-ticker", () => ({
  NumberTicker: ({ value, suffix = "" }: { value: number; suffix?: string }) => (
    <span>{`${value}${suffix}`}</span>
  ),
}));

const VERDICT = {
  verdict_code: "V_ORANGE_CIVIL_CAP_EXCEEDED",
  severity: "ORANGE",
  kernel_signal: null,
  apr_vn_365: 90.5,
  apr_min_bound: null,
  apr_max_bound: null,
  ear_xirr: null,
  lost_workdays: 4.3,
  official_hotline_verify: null,
  contradictions: [],
  headline_vi: "x",
  tts_voice_script: "x",
  cited_clauses: [],
} as VerdictSummary;

describe("useSseContractAudit.setVoiceResult (B5)", () => {
  it("B5: voice giữ normalized_terms -> thẻ hiện khấu trừ 1.500.000 đ, không phải 'đủ gốc'", () => {
    const { result } = renderHook(() => useSseContractAudit({}));
    act(() => {
      result.current.setVoiceResult(
        "22222222-2222-7222-8222-222222222222",
        VERDICT,
        {
          nominal_principal_vnd: 10_000_000,
          net_disbursed_vnd: 8_500_000,
          total_repayment_vnd: 11_000_000,
          tenure_days: 30,
          upfront_fee_amount_vnd: null,
        }
      );
    });
    const done = result.current.state.result!;
    expect(done.source).toBe("voice");
    expect(done.fields?.nominal_principal_vnd).toBe(10_000_000);
    expect(done.fields?.net_disbursed_vnd).toBe(8_500_000);
    expect(done.terms).toEqual({ total_repayment_vnd: 11_000_000, tenure_days: 30 });

    render(
      <VerdictReceiptCard
        result={done}
        isRecalculating={false}
        isSpeaking={false}
        onSpeak={vi.fn()}
        onStopSpeak={vi.fn()}
        onRecalculate={vi.fn()}
        onQuickCalculate={vi.fn()}
        onReset={vi.fn()}
      />
    );
    expect(screen.getByText(/-1\.500\.000/)).toBeInTheDocument();
    expect(screen.queryByText(/đủ gốc/)).not.toBeInTheDocument();
  });

  it("B5: voice không có normalized_terms vẫn hoạt động (fields null)", () => {
    const { result } = renderHook(() => useSseContractAudit({}));
    act(() => {
      result.current.setVoiceResult("33333333-3333-7333-8333-333333333333", VERDICT);
    });
    expect(result.current.state.result?.fields).toBeNull();
    expect(result.current.state.result?.terms).toBeNull();
  });
});

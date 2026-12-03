/**
 * T07 / B3 — `audit.fields_extracted` mang `total_repayment_vnd` + `tenure_days` (tuỳ chọn).
 * Hook phải gán vào `result.terms` để thẻ điền sẵn số THẬT; thiếu/null -> terms null (không bịa).
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditFieldsExtractedEvent } from "@/lib/sse-types";

type Callbacks = {
  onSanitized: (d: unknown) => void;
  onVietqrDecoded: (d: unknown) => void;
  onFieldsExtracted: (d: AuditFieldsExtractedEvent) => void;
  onVerdictComputed: (d: unknown) => void;
  onLegalExplained: (d: unknown) => void;
};

let fieldsPayload: AuditFieldsExtractedEvent;

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    streamSampleAudit: async ({ callbacks }: { callbacks: Callbacks }) => {
      callbacks.onSanitized({
        audit_id: "00000000-0000-7000-8000-0000000000b3",
        image_count: 1,
        blur_ok: true,
        elapsed_ms: 25,
      });
      callbacks.onVietqrDecoded({ found: false, mule_quorum_hit: false });
      callbacks.onFieldsExtracted(fieldsPayload);
      callbacks.onVerdictComputed({
        verdict_code: "V_GREEN_TRANSPARENT",
        severity: "GREEN",
        kernel_signal: null,
        apr_vn_365: 16.2,
        contradictions: [],
      });
      callbacks.onLegalExplained({ headline_vi: "x", tts_voice_script: "x", cited_clauses: [] });
    },
  };
});

const { useSseContractAudit } = await import("../useSseContractAudit");

const BASE_FIELDS: AuditFieldsExtractedEvent = {
  claimed_lender: "Vietcombank",
  nominal_principal_vnd: 20_000_000,
  net_disbursed_vnd: 20_000_000,
  upfront_fee_demanded: false,
  upfront_fee_amount_vnd: null,
  upfront_reason: null,
  confidence: 1,
};

async function runSample() {
  const { result } = renderHook(() => useSseContractAudit({}));
  await act(async () => {
    await result.current.runSample("clean_bank_loan", 350_000);
  });
  return result.current.state.result!;
}

describe("useSseContractAudit.runSample (B3)", () => {
  beforeEach(() => {
    fieldsPayload = { ...BASE_FIELDS };
  });

  it("B3: fields_extracted có tổng trả + số ngày -> result.terms là số thật của backend", async () => {
    fieldsPayload = { ...BASE_FIELDS, total_repayment_vnd: 21_540_000, tenure_days: 360 };
    const done = await runSample();
    expect(done.source).toBe("sample");
    expect(done.terms).toEqual({ total_repayment_vnd: 21_540_000, tenure_days: 360 });
  });

  it("B3: backend gửi null cả hai -> terms null (không bịa)", async () => {
    fieldsPayload = { ...BASE_FIELDS, total_repayment_vnd: null, tenure_days: null };
    const done = await runSample();
    expect(done.terms).toBeNull();
  });

  it("B3: payload cũ không có 2 field (tương thích ngược) -> terms null", async () => {
    const done = await runSample();
    expect(done.terms).toBeNull();
  });

  it("B3: chỉ biết 1 trong 2 số -> giữ đúng số đã biết, số kia null", async () => {
    fieldsPayload = { ...BASE_FIELDS, total_repayment_vnd: 10_800_000, tenure_days: null };
    const done = await runSample();
    expect(done.terms).toEqual({ total_repayment_vnd: 10_800_000, tenure_days: null });
  });
});

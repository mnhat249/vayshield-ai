/**
 * T06a / B11 — sau audit.error có audit_id, form 3 ô phải POST /api/v1/audits/{audit_id}/recalculate
 * (contracts/sse-events.schema.json: Tầng 4 fallback). Không có audit_id -> quick-calculate.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  streamContractAudit: vi.fn(),
  recalculateAudit: vi.fn(),
  quickCalculateLoan: vi.fn(),
  streamSampleAudit: vi.fn(),
}));

vi.mock("@/lib/api-client", async () => {
  class ApiClientError extends Error {}
  return { ...api, ApiClientError };
});
vi.mock("@/lib/image-sanitizer", () => ({
  sanitizeContractImages: async (files: File[]) => files,
}));
vi.mock("@/hooks/useJourneyBootstrap", () => ({
  useJourneyBootstrap: () => ({ quick_samples: [] }),
}));
vi.mock("@/hooks/useVietnameseVoice", () => ({
  useVietnameseVoice: () => ({ speak: vi.fn(), stop: vi.fn(), isSpeaking: false }),
}));
vi.mock("@/components/v0-blocks/voice-terms-drawer", () => ({ VoiceTermsDrawer: () => null }));
vi.mock("@/components/craft/number-ticker", () => ({
  NumberTicker: ({ value, suffix = "" }: { value: number; suffix?: string }) => (
    <span>{`${value}${suffix}`}</span>
  ),
}));
vi.mock("@/components/craft/file-dropzone-pro", () => ({
  FileDropzonePro: ({ onFilesChange }: { onFilesChange: (f: File[]) => void }) => (
    <button
      type="button"
      onClick={() => onFilesChange([new File(["x"], "hop-dong.png", { type: "image/png" })])}
    >
      thêm ảnh giả
    </button>
  ),
}));

import { AuditWorkbench } from "../audit-workbench";

const AUDIT_ID = "44444444-4444-7444-8444-444444444444";
const VERDICT = {
  verdict_code: "V_GREEN_TRANSPARENT",
  severity: "GREEN",
  kernel_signal: null,
  apr_vn_365: 14.1,
  apr_min_bound: null,
  apr_max_bound: null,
  ear_xirr: null,
  lost_workdays: 0,
  official_hotline_verify: null,
  contradictions: [],
  headline_vi: "x",
  tts_voice_script: "x",
  cited_clauses: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.recalculateAudit.mockResolvedValue({
    audit_id: AUDIT_ID,
    verdict: VERDICT,
    computed_in_ms: 3,
    llm_calls: 0,
  });
  api.quickCalculateLoan.mockResolvedValue(VERDICT);
});

async function failAudit(withAuditId: boolean) {
  api.streamContractAudit.mockImplementation(
    async ({ callbacks }: { callbacks: Record<string, (d: unknown) => void> }) => {
      if (withAuditId) {
        callbacks.onSanitized({ audit_id: AUDIT_ID, image_count: 1, blur_ok: true, elapsed_ms: 5 });
      }
      callbacks.onErrorEvent({
        code: "SERVICE_DEGRADED",
        message_vi: "Ảnh khó đọc",
        trace_id: "t",
        retryable: true,
        fallback: "MANUAL_3_FIELD_FORM",
      });
    }
  );
  render(<AuditWorkbench />);
  fireEvent.click(screen.getByText("thêm ảnh giả"));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
  });
  fireEvent.click(screen.getByRole("button", { name: "Nhập số tiền thay thế" }));
  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: "Nhập số tiền" }));
  await user.click(screen.getByRole("button", { name: "Tính lãi thật" }));
}

describe("B11: recovery sau audit.error", () => {
  it("B11: có audit_id -> POST recalculate đúng body contract, không gọi quick-calculate", async () => {
    await failAudit(true);
    await vi.waitFor(() => expect(api.recalculateAudit).toHaveBeenCalledTimes(1));
    const [id, body] = api.recalculateAudit.mock.calls[0];
    expect(id).toBe(AUDIT_ID);
    expect(body).toEqual({
      nominal_principal_vnd: 10_000_000,
      net_disbursed_vnd: 6_500_000,
      total_repayment_vnd: 10_800_000,
      tenure_days: 14,
      deducted_fees_vnd: 3_500_000,
      upfront_fee_amount_vnd: 0,
    });
    expect(api.quickCalculateLoan).not.toHaveBeenCalled();
  });

  it("B11: không có audit_id (lỗi trước pha 1) -> quick-calculate", async () => {
    await failAudit(false);
    await vi.waitFor(() => expect(api.quickCalculateLoan).toHaveBeenCalledTimes(1));
    expect(api.recalculateAudit).not.toHaveBeenCalled();
  });
});

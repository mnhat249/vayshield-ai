/**
 * T06a — Thẻ kết quả: B1 (đơn vị %/năm), B2 (biểu đồ xoáy nợ), B3 (không điền số bịa),
 * B4 (mẫu 1 chạm không gọi /recalculate).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CompletedAuditResult } from "@/hooks/useSseContractAudit";
import type { VerdictSummary } from "@/lib/sse-types";

vi.mock("@/components/craft/number-ticker", () => ({
  NumberTicker: ({ value, suffix = "" }: { value: number; suffix?: string }) => (
    <span data-testid="ticker">{`${value}${suffix}`}</span>
  ),
}));

import { VerdictReceiptCard } from "../verdict-receipt-card";

function verdict(over: Partial<VerdictSummary> = {}): VerdictSummary {
  return {
    verdict_code: "V_GREEN_TRANSPARENT",
    severity: "GREEN",
    kernel_signal: null,
    apr_vn_365: 14.115,
    apr_min_bound: null,
    apr_max_bound: null,
    ear_xirr: null,
    lost_workdays: 0,
    official_hotline_verify: null,
    contradictions: [],
    headline_vi: "x",
    tts_voice_script: "x",
    cited_clauses: [],
    ...over,
  } as VerdictSummary;
}

function result(over: Partial<CompletedAuditResult> = {}): CompletedAuditResult {
  return {
    auditId: "quick-calc",
    source: "quick",
    sanitized: null,
    vietqr: null,
    fields: {
      claimed_lender: null,
      nominal_principal_vnd: 10_000_000,
      net_disbursed_vnd: 8_500_000,
      upfront_fee_demanded: false,
      upfront_fee_amount_vnd: null,
      upfront_reason: null,
      confidence: 1,
    },
    verdict: verdict(),
    ...over,
  };
}

function setup(res: CompletedAuditResult) {
  const onRecalculate = vi.fn().mockResolvedValue({});
  const onQuickCalculate = vi.fn().mockResolvedValue({});
  render(
    <VerdictReceiptCard
      result={res}
      isRecalculating={false}
      isSpeaking={false}
      onSpeak={vi.fn()}
      onStopSpeak={vi.fn()}
      onRecalculate={onRecalculate}
      onQuickCalculate={onQuickCalculate}
      onReset={vi.fn()}
    />
  );
  return { onRecalculate, onQuickCalculate };
}

async function openEditForm() {
  const toggle = screen.getByRole("button", { name: /Sửa nhanh 3 ô/ });
  if (toggle.getAttribute("aria-expanded") !== "true") {
    await userEvent.click(toggle);
  }
}

afterEach(() => vi.restoreAllMocks());

describe("B1: lãi suất không bị nhân 100 lần hai", () => {
  it("B1: apr_vn_365 = 14.115 hiện 14,1% (không phải 1.411,5%) và thanh so sánh không đỏ", () => {
    setup(result());
    expect(screen.getByTestId("ticker")).toHaveTextContent("14.1%");
    expect(screen.queryByText(/1\.411/)).not.toBeInTheDocument();
    expect(screen.getByText(/14,1% \/ năm/)).toBeInTheDocument();
    const row = screen.getByText("Lãi thực tế của khoản vay này").parentElement as HTMLElement;
    expect(row.innerHTML).not.toContain("text-danger");
    expect(row.parentElement?.innerHTML).not.toContain("bg-danger");
  });

  it("B1: apr_vn_365 = 1724.7 hiển thị 1.724,7%", () => {
    setup(result({ verdict: verdict({ apr_vn_365: 1724.7, verdict_code: "V_RED_CRIMINAL_USURY" }) }));
    expect(screen.getByText(/1\.724,7% \/ năm/)).toBeInTheDocument();
  });

  it("B1: INFINITE_APR_ADVANCE_FEE_SCAM vào nhánh vô cực", () => {
    setup(
      result({
        verdict: verdict({
          apr_vn_365: null,
          kernel_signal: "INFINITE_APR_ADVANCE_FEE_SCAM",
          verdict_code: "V_RED_ADVANCE_FEE",
        }),
      })
    );
    expect(screen.getAllByText(/Vô cực/).length).toBeGreaterThan(0);
  });
});

describe("B2: biểu đồ xoáy nợ 30-60-90", () => {
  it("B2: accordion đóng sẵn; mở ra có 3 cột 30/60/90 và nhãn 'ước tính nếu gia hạn'", async () => {
    setup(
      result({
        terms: { total_repayment_vnd: 11_800_000, tenure_days: 7 },
        fields: {
          claimed_lender: null,
          nominal_principal_vnd: 10_000_000,
          net_disbursed_vnd: 10_000_000,
          upfront_fee_demanded: false,
          upfront_fee_amount_vnd: null,
          upfront_reason: null,
          confidence: 1,
        },
      })
    );
    const trigger = screen.getByRole("button", { name: /Xem biểu đồ xoáy nợ 30-60-90 ngày/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("debt-spiral-list")).not.toBeInTheDocument();
    await userEvent.click(trigger);
    const list = await screen.findByTestId("debt-spiral-list");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("30 ngày");
    expect(items[1]).toHaveTextContent("60 ngày");
    expect(items[2]).toHaveTextContent("90 ngày");
    // số chuẩn từ backend: 33.400.000 sau 90 ngày (nhãn số - không chỉ dựa vào màu, EC-UX07)
    expect(items[2]).toHaveTextContent("33.400.000");
    expect(screen.getAllByText(/ước tính nếu gia hạn/i).length).toBeGreaterThan(0);
    // Recharts BarChart: đúng 3 cột (30/60/90) trong ChartContainer
    expect(document.querySelector('[data-slot="chart"]')).not.toBeNull();
    expect(document.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(3);
  });

  it("B2: thiếu tổng phải trả/số ngày thì không vẽ, báo 'Cần đủ 3 số để vẽ biểu đồ'", async () => {
    setup(result());
    await userEvent.click(screen.getByRole("button", { name: /Xem biểu đồ xoáy nợ/ }));
    expect(await screen.findByText(/Cần đủ 3 số để vẽ biểu đồ/)).toBeInTheDocument();
    // Dải "Sửa nhanh 3 ô" nằm DƯỚI accordion: chỉ dẫn phải đúng vị trí.
    expect(screen.getByText(/Sửa nhanh 3 ô.*phía dưới/)).toBeInTheDocument();
    expect(screen.queryByText(/phía trên/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("debt-spiral-list")).not.toBeInTheDocument();
  });

  it("B2: khấu trừ đầu kỳ không cộng lặp — mốc 30 ngày khớp tổng phải trả trên thẻ", async () => {
    setup(
      result({
        terms: { total_repayment_vnd: 11_000_000, tenure_days: 30 },
        fields: {
          claimed_lender: null,
          nominal_principal_vnd: 10_000_000,
          net_disbursed_vnd: 8_500_000,
          upfront_fee_demanded: false,
          upfront_fee_amount_vnd: null,
          upfront_reason: null,
          confidence: 1,
        },
      })
    );
    await userEvent.click(screen.getByRole("button", { name: /Xem biểu đồ xoáy nợ/ }));
    const items = within(await screen.findByTestId("debt-spiral-list")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("11.000.000");
    expect(items[0]).not.toHaveTextContent("12.500.000");
    expect(items[2]).toHaveTextContent("13.000.000");
  });

  it("B2: chỉ có khấu trừ đầu kỳ (trả đúng gốc ghi) -> nói rõ không có phí gia hạn, không bịa", async () => {
    setup(
      result({
        terms: { total_repayment_vnd: 3_000_000, tenure_days: 14 },
        fields: {
          claimed_lender: null,
          nominal_principal_vnd: 3_000_000,
          net_disbursed_vnd: 2_850_000,
          upfront_fee_demanded: false,
          upfront_fee_amount_vnd: null,
          upfront_reason: null,
          confidence: 1,
        },
      })
    );
    await userEvent.click(screen.getByRole("button", { name: /Xem biểu đồ xoáy nợ/ }));
    expect(await screen.findByText(/chưa có phí gia hạn để ước tính/)).toBeInTheDocument();
    expect(screen.queryByText(/Cần đủ 3 số/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("debt-spiral-list")).not.toBeInTheDocument();
  });
});

describe("B3: không điền sẵn số người dùng chưa nhập", () => {
  it("B3: mẫu không có tổng trả/số ngày -> ô trống, nút tính lại disabled", async () => {
    setup(result({ source: "sample", auditId: "00000000-0000-7000-8000-000000000001" }));
    await openEditForm();
    const total = screen.getByLabelText(/Tổng số tiền phải trả lại/);
    const days = screen.getByLabelText(/Thời hạn vay/);
    expect(total).toHaveValue("");
    expect(days).toHaveValue("");
    expect(screen.getByRole("button", { name: "Tính lại lãi thực tế" })).toBeDisabled();
    // gốc và thực nhận lấy từ dữ liệu thật
    expect(screen.getByLabelText(/Số tiền ghi trên hợp đồng/)).toHaveValue("10.000.000");
    expect(screen.getByLabelText(/Số tiền bạn thực nhận/)).toHaveValue("8.500.000");
  });

  it("B3: có terms từ quick-calc/voice thì điền đúng số đó, nút bật", async () => {
    setup(result({ terms: { total_repayment_vnd: 9_900_000, tenure_days: 45 } }));
    await openEditForm();
    expect(screen.getByLabelText(/Tổng số tiền phải trả lại/)).toHaveValue("9.900.000");
    expect(screen.getByLabelText(/Thời hạn vay/)).toHaveValue("45");
    expect(screen.getByRole("button", { name: "Tính lại lãi thực tế" })).toBeEnabled();
  });

  it("B3: nhập đủ hai ô thì nút tính lại bật", async () => {
    setup(result({ source: "sample", auditId: "s" }));
    await openEditForm();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Tổng số tiền phải trả lại/), "9900000");
    await user.type(screen.getByLabelText(/Thời hạn vay/), "30");
    expect(screen.getByRole("button", { name: "Tính lại lãi thực tế" })).toBeEnabled();
  });
});

describe("B4: chỉ gọi /recalculate cho audit có thật trên server", () => {
  it("B4: mẫu 1 chạm -> tính lại gọi quick-calculate, KHÔNG gọi recalculate, không console.error", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { onRecalculate, onQuickCalculate } = setup(
      result({
        source: "sample",
        auditId: "00000000-0000-7000-8000-000000000001",
        terms: { total_repayment_vnd: 9_900_000, tenure_days: 30 },
      })
    );
    await openEditForm();
    fireEvent.submit(screen.getByRole("button", { name: "Tính lại lãi thực tế" }).closest("form")!);
    await vi.waitFor(() => expect(onQuickCalculate).toHaveBeenCalledTimes(1));
    expect(onRecalculate).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
  });

  it("B4: audit ảnh thật -> gọi recalculate với audit_id", async () => {
    const { onRecalculate, onQuickCalculate } = setup(
      result({
        source: "photo",
        auditId: "11111111-1111-7111-8111-111111111111",
        terms: { total_repayment_vnd: 9_900_000, tenure_days: 30 },
      })
    );
    await openEditForm();
    fireEvent.submit(screen.getByRole("button", { name: "Tính lại lãi thực tế" }).closest("form")!);
    await vi.waitFor(() => expect(onRecalculate).toHaveBeenCalledTimes(1));
    expect(onRecalculate.mock.calls[0][0]).toBe("11111111-1111-7111-8111-111111111111");
    expect(onQuickCalculate).not.toHaveBeenCalled();
  });
});

describe("B5: khấu trừ hiển thị đúng từ số đã có", () => {
  it("B5: gốc 10.000.000, thực nhận 8.500.000 -> bị trừ 1.500.000", () => {
    setup(result());
    expect(screen.getByText(/-1\.500\.000/)).toBeInTheDocument();
  });
});

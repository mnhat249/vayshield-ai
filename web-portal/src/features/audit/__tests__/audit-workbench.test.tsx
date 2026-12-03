/**
 * T06 — AuditWorkbench: phí ứng trước nhập tay, Thử lại giữ ảnh, chống bấm đúp.
 * Mã edge case: EC-UX11, EC-UX23, EC-UX26.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  runAudit: vi.fn(),
  runSample: vi.fn(),
  runQuickCalculate: vi.fn(),
  retryLast: vi.fn(),
  mode: { next: "pending" as "pending" | "error" | "done", sample: "pending", quickFails: false },
}));

vi.mock("@/hooks/useSseContractAudit", async () => {
  const React = await import("react");
  return {
    useSseContractAudit: () => {
      const [state, setState] = React.useState<Record<string, unknown>>({
        status: "idle",
        completedStepCount: 0,
        result: null,
        errorMessage: null,
        isRecalculating: false,
      });
      return {
        state,
        runAudit: async (...a: unknown[]) => {
          spies.runAudit(...a);
          if (spies.mode.next === "pending") return new Promise<void>(() => {});
          if (spies.mode.next === "error") {
            setState((s) => ({ ...s, status: "error", errorMessage: "Mạng yếu" }));
          } else {
            setState((s) => ({
              ...s,
              status: "done",
              result: { auditId: "a1", verdict: { tone: "green" } },
            }));
          }
        },
        runSample: async (...a: unknown[]) => {
          spies.runSample(...a);
          if (spies.mode.sample === "error") {
            setState((s) => ({ ...s, status: "error", errorMessage: "Mẫu lỗi" }));
            return;
          }
          return new Promise<void>(() => {});
        },
        runQuickCalculate: async (...a: unknown[]) => {
          spies.runQuickCalculate(...a);
          if (spies.mode.quickFails) throw new Error("boom");
        },
        retryLast: spies.retryLast,
        recalculate: vi.fn(),
        setVoiceResult: vi.fn(),
        reset: () =>
          setState({ status: "idle", completedStepCount: 0, result: null, errorMessage: null }),
        hasLastFiles: true,
      };
    },
  };
});
vi.mock("@/hooks/useJourneyBootstrap", () => ({
  useJourneyBootstrap: () => ({
    quick_samples: [
      {
        sample_id: "s1",
        tone: "red",
        badge_vi: "Đỏ",
        title_vi: "Mẫu 1",
        subtitle_vi: "Phụ",
        highlight_metric_vi: "500%",
      },
    ],
  }),
}));
vi.mock("@/hooks/useVietnameseVoice", () => ({
  useVietnameseVoice: () => ({ speak: vi.fn(), stop: vi.fn(), isSpeaking: false }),
}));
vi.mock("@/components/v0-blocks/voice-terms-drawer", () => ({ VoiceTermsDrawer: () => null }));
vi.mock("@/components/craft/file-dropzone-pro", () => ({
  FileDropzonePro: ({
    files,
    onFilesChange,
  }: {
    files: File[];
    onFilesChange: (f: File[]) => void;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => onFilesChange([new File(["x"], "hop-dong.png", { type: "image/png" })])}
      >
        thêm ảnh giả
      </button>
      <ul>
        {files.map((f) => (
          <li key={f.name}>{f.name}</li>
        ))}
      </ul>
    </div>
  ),
}));
vi.mock("@/features/audit/verdict-receipt-card", () => ({
  VerdictReceiptCard: () => <div>verdict-card</div>,
}));

import { AuditWorkbench } from "../audit-workbench";

beforeEach(() => {
  vi.clearAllMocks();
  spies.mode.next = "pending";
  spies.mode.sample = "pending";
  spies.mode.quickFails = false;
});

describe("AuditWorkbench", () => {
  it("EC-UX11: bấm ba lần chỉ khởi động 1 lượt audit và khoá các nút", () => {
    render(<AuditWorkbench />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    const submit = screen.getByRole("button", { name: "Kiểm tra hợp đồng" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(spies.runAudit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Đang đọc ảnh/ })).toBeDisabled();
    const sample = screen.getByRole("button", { name: /Mẫu 1/ });
    expect(sample).toBeDisabled();
    expect(sample).toHaveAttribute("aria-describedby", "audit-busy-note");
    expect(document.getElementById("audit-busy-note")).toHaveTextContent("Đang đọc ảnh");
    fireEvent.click(sample);
    expect(spies.runSample).not.toHaveBeenCalled();
  });

  it("EC-UX23: lỗi giữa chừng giữ ảnh, Thử lại gọi retryLast đúng 1 lần", async () => {
    spies.mode.next = "error";
    render(<AuditWorkbench />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
    });
    expect(screen.getByText(/Mạng yếu/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    });
    expect(spies.retryLast).toHaveBeenCalledTimes(1);
  });

  it("EC-UX23: 'Chọn ảnh khác' là hành động chủ động duy nhất xoá ảnh", async () => {
    spies.mode.next = "error";
    render(<AuditWorkbench />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Chọn ảnh khác" }));
    expect(screen.queryByText("hop-dong.png")).not.toBeInTheDocument();
  });

  it("EC-UX26: nhập 2.500.000 gửi đúng 2500000 đồng", async () => {
    const user = userEvent.setup();
    render(<AuditWorkbench />);
    await user.click(screen.getByRole("tab", { name: "Nhập số tiền" }));
    await user.click(screen.getByLabelText(/đòi chuyển phí/));
    const fee = screen.getByLabelText(/Số tiền phí ứng trước/);
    expect(fee).toHaveAttribute("inputmode", "numeric");
    await user.type(fee, "2500000");
    expect(fee).toHaveValue("2.500.000");
    await user.click(screen.getByRole("button", { name: "Tính lãi thật" }));
    expect(spies.runQuickCalculate).toHaveBeenCalledTimes(1);
    expect(spies.runQuickCalculate.mock.calls[0][0]).toMatchObject({
      upfront_fee_demanded: true,
      upfront_fee_amount_vnd: 2500000,
    });
  });

  it("EC-UX26: ô phí trống báo lỗi inline và không gửi", async () => {
    const user = userEvent.setup();
    render(<AuditWorkbench />);
    await user.click(screen.getByRole("tab", { name: "Nhập số tiền" }));
    await user.click(screen.getByLabelText(/đòi chuyển phí/));
    await user.click(screen.getByRole("button", { name: "Tính lãi thật" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/phí/i);
    expect(spies.runQuickCalculate).not.toHaveBeenCalled();
  });

  it("lỗi audit không gọi onAuditCompleted(true); thành công mới gọi true", async () => {
    const onDone = vi.fn();
    spies.mode.next = "error";
    const { unmount } = render(<AuditWorkbench onAuditCompleted={onDone} />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
    });
    expect(onDone).not.toHaveBeenCalledWith(true);
    unmount();

    spies.mode.next = "done";
    render(<AuditWorkbench onAuditCompleted={onDone} />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
    });
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it("EC-UX23: mẫu lỗi rồi Thử lại gọi runSample đúng id, không gọi retryLast", async () => {
    spies.mode.sample = "error";
    render(<AuditWorkbench />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Mẫu 1/ }));
    });
    expect(spies.runSample).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    });
    expect(spies.runSample).toHaveBeenCalledTimes(2);
    expect(spies.runSample.mock.calls[1][0]).toBe("s1");
    expect(spies.retryLast).not.toHaveBeenCalled();
  });

  it("EC-UX23: 'Nhập số tiền thay thế' vẫn giữ ảnh đã chọn", async () => {
    spies.mode.next = "error";
    render(<AuditWorkbench />);
    fireEvent.click(screen.getByText("thêm ảnh giả"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kiểm tra hợp đồng" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Nhập số tiền thay thế" }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Ảnh hợp đồng" }));
    expect(screen.getByText("hop-dong.png")).toBeInTheDocument();
  });

  it("tính nhanh lỗi hiện thông báo inline", async () => {
    spies.mode.quickFails = true;
    const user = userEvent.setup();
    render(<AuditWorkbench />);
    await user.click(screen.getByRole("tab", { name: "Nhập số tiền" }));
    await user.click(screen.getByRole("button", { name: "Tính lãi thật" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Chưa tính được/);
  });

  it("EC-UX26: phí vượt 1.000.000.000 đồng bị chặn, không gửi", async () => {
    const user = userEvent.setup();
    render(<AuditWorkbench />);
    await user.click(screen.getByRole("tab", { name: "Nhập số tiền" }));
    await user.click(screen.getByLabelText(/đòi chuyển phí/));
    await user.type(screen.getByLabelText(/Số tiền phí ứng trước/), "2000000000");
    await user.click(screen.getByRole("button", { name: "Tính lãi thật" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/tối đa/);
    expect(spies.runQuickCalculate).not.toHaveBeenCalled();
  });
});

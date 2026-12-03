import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EmergencyAlertPayload } from "@/lib/sse-types";

// Bắt lại options truyền vào hook WS để giả lập frame server đúng contracts/ws-protocol.json.
type HookOptions = {
  onEmergencyAlert?: (a: EmergencyAlertPayload) => void;
  onAlertAckSent?: (id: string, at: string) => void;
  onAlertDigest?: (d: {
    stale_alert_count: number;
    oldest_raised_at: string | null;
    summary_vi: string;
  }) => void;
};
const hook = vi.hoisted(() => ({ last: null as HookOptions | null }));
vi.mock("@/hooks/useGuardianWebSocket", () => ({
  useGuardianWebSocket: (opts: HookOptions) => {
    hook.last = opts;
    return { status: "connected", lastError: null, reconnectNow: vi.fn() };
  },
}));

const speak = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useVietnameseVoice", () => ({
  useVietnameseVoice: () => ({ speak, stop: vi.fn(), isSpeaking: false, blockedAutoplay: false }),
}));

const api = vi.hoisted(() => ({ sendGuardianRescueCard: vi.fn(), confirmFamilyPairing: vi.fn() }));
vi.mock("@/lib/api-client", () => api);

const toastFns = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFns }));

import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const ESC = "01945000-1111-7222-8333-444455556666";

function alertAt(raisedAt: string, id = ESC): EmergencyAlertPayload {
  return {
    escalation_id: id,
    borrower_display_label: "Mẹ",
    hsm_state: "S7_ESCALATED_SCAM_CONFIRMED",
    detected_axes: ["C7"],
    headline_vi: "Mẹ có dấu hiệu đang bị gọi điện lừa chuyển tiền",
    body_vi: "Hãy gọi ngay cho Mẹ.",
    raised_at: raisedAt,
    require_ack: true,
  };
}

const vibrate = vi.fn();

beforeEach(() => {
  hook.last = null;
  speak.mockReset();
  vibrate.mockReset();
  Object.values(toastFns).forEach((f) => f.mockReset());
  api.sendGuardianRescueCard.mockReset();
  Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
  useVayShieldStore.getState().resetAllLocalData();
  useVayShieldStore.getState().setGuardianSession({
    linkId: "01945000-aaaa-7222-8333-444455556666",
    guardianAlias: "Con trai",
    borrowerDisplayLabel: "Mẹ",
    token: "guardian-token-test",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  });
});

afterEach(() => {
  useVayShieldStore.getState().setGuardianSession(null);
});

function pushAlert(alert: EmergencyAlertPayload) {
  act(() => {
    hook.last?.onEmergencyAlert?.(alert);
    hook.last?.onAlertAckSent?.(alert.escalation_id, new Date().toISOString());
  });
}

describe("Cổng người thân — nhận báo động & dòng thời gian leo thang", () => {
  it("màn hình trực: WS đã kết nối, chưa có cảnh báo", () => {
    render(<GuardianWorkbench />);
    expect(screen.getByRole("heading", { name: /Đang bảo hộ Mẹ/ })).toBeInTheDocument();
    expect(screen.getByText("Trực tuyến")).toBeInTheDocument();
    expect(screen.getByText(/Hiện chưa có cảnh báo/)).toBeInTheDocument();
  });

  it("báo động mới: rung + đọc to + hiện timeline WS xong, ACK bởi chính mình, SMS đã hủy", () => {
    render(<GuardianWorkbench />);
    pushAlert(alertAt(new Date(Date.now() - 200).toISOString()));

    expect(screen.getByText(/Mẹ có dấu hiệu đang bị gọi điện/)).toBeInTheDocument();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);

    const timeline = screen.getByRole("region", { name: /Đường đi của báo động/ });
    const step = (key: string) => timeline.querySelector(`[data-step="${key}"]`)!;
    expect(step("WEBSOCKET").getAttribute("data-status")).toBe("done");
    expect(step("ACK").getAttribute("data-status")).toBe("done");
    expect(within(step("ACK") as HTMLElement).getByText(/Con trai \(bạn\) xác nhận sau/)).toBeInTheDocument();
    expect(step("FALLBACK").getAttribute("data-status")).toBe("cancelled");
  });

  it("mở từ thông báo đẩy (?esc=) → bước Thông báo đẩy đánh dấu xong", () => {
    render(<GuardianWorkbench pushEscalationId={ESC} />);
    pushAlert(alertAt(new Date().toISOString()));
    const timeline = screen.getByRole("region", { name: /Đường đi của báo động/ });
    expect(timeline.querySelector('[data-step="WEB_PUSH"]')?.getAttribute("data-status")).toBe("done");
  });

  it("gửi thẻ giải cứu → biên nhận xanh kèm giờ gửi và độ trễ", async () => {
    api.sendGuardianRescueCard.mockResolvedValue({
      rescue_card_id: "01945000-bbbb-7222-8333-444455556666",
      delivered_via: ["WEBSOCKET"],
      queued: false,
      sent_at: new Date().toISOString(),
    });
    render(<GuardianWorkbench />);
    pushAlert(alertAt(new Date().toISOString()));

    fireEvent.click(screen.getByRole("button", { name: /Dừng lại, gọi cho con ngay/ }));
    await waitFor(() => expect(screen.getByText(/Đã gửi thẻ giải cứu lúc/)).toBeInTheDocument());
    expect(api.sendGuardianRescueCard).toHaveBeenCalledWith("guardian-token-test", {
      card_type: "CALL_ME_NOW",
      escalation_id: ESC,
    });
    expect(screen.getByText(/Thẻ đã tới máy của Mẹ sau \d+ ms/)).toBeInTheDocument();
  });

  it("máy người vay mất mạng (queued) → báo thẻ sẽ hiện khi kết nối lại", async () => {
    api.sendGuardianRescueCard.mockResolvedValue({
      rescue_card_id: "01945000-cccc-7222-8333-444455556666",
      delivered_via: [],
      queued: true,
      sent_at: new Date().toISOString(),
    });
    render(<GuardianWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: /Nhắc đừng vội chuyển tiền/ }));
    await waitFor(() => expect(screen.getByText(/đang mất mạng/)).toBeInTheDocument());
  });

  it("gửi thẻ lỗi mạng → toast lỗi, không hiện biên nhận giả", async () => {
    api.sendGuardianRescueCard.mockRejectedValue(new Error("Kết nối đang bận"));
    render(<GuardianWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: /Nhắc Mẹ gọi lại ngay/ }));
    await waitFor(() => expect(toastFns.error).toHaveBeenCalledWith("Kết nối đang bận"));
    expect(screen.queryByText(/Đã gửi thẻ giải cứu lúc/)).not.toBeInTheDocument();
  });
});

describe("S2-EC45 chế độ đêm trên /guardian", () => {
  it("S2-EC45: cảnh báo cũ > 45 phút KHÔNG rung, KHÔNG đọc to, chỉ hiện bản tin tóm tắt im lặng", () => {
    render(<GuardianWorkbench />);
    pushAlert(alertAt(new Date(Date.now() - 50 * 60_000).toISOString()));

    expect(vibrate).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
    expect(toastFns.error).not.toHaveBeenCalled();
    expect(screen.queryByText(/Mẹ có dấu hiệu đang bị gọi điện/)).not.toBeInTheDocument();
    const digest = screen.getByTestId("night-digest");
    expect(within(digest).getByText(/Chế độ đêm · 1 cảnh báo cũ/)).toBeInTheDocument();
  });

  it("S2-EC45: EVENT_ALERT_DIGEST từ server + tin cũ khác được gộp cộng dồn, bấm Đã xem để ẩn", () => {
    render(<GuardianWorkbench />);
    act(() =>
      hook.last?.onAlertDigest?.({
        stale_alert_count: 3,
        oldest_raised_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
        summary_vi: "Có 3 cảnh báo cũ đã được ghi nhận khi bạn vắng mặt.",
      })
    );
    pushAlert(alertAt(new Date(Date.now() - 46 * 60_000).toISOString(), "01945000-dddd-7222-8333-444455556666"));

    expect(screen.getByText(/Chế độ đêm · 4 cảnh báo cũ/)).toBeInTheDocument();
    expect(vibrate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Đã xem" }));
    expect(screen.queryByTestId("night-digest")).not.toBeInTheDocument();
  });

  it("S2-EC45: tin mới sau bản tin cũ vẫn rung chuông bình thường", () => {
    render(<GuardianWorkbench />);
    act(() =>
      hook.last?.onAlertDigest?.({ stale_alert_count: 1, oldest_raised_at: null, summary_vi: "cũ" })
    );
    pushAlert(alertAt(new Date().toISOString()));
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("night-digest")).toBeInTheDocument();
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const confirm = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => ({
  support: "supported" as string,
  perm: "default" as string,
  sub: null as unknown,
  hang: false,
}));

vi.mock("@/lib/api-client", () => ({
  confirmFamilyPairing: confirm,
  sendGuardianRescueCard: vi.fn(),
}));

vi.mock("@/hooks/useGuardianWebSocket", () => ({
  useGuardianWebSocket: () => ({ status: "connected", reconnectNow: vi.fn() }),
}));

vi.mock("@/lib/push", () => ({
  getBrowserPushEnv: () => ({}),
  getPushSupport: () => push.support,
  getPermissionState: () => push.perm,
  registerServiceWorker: vi.fn(async () => true),
  subscribeForPush: vi.fn(() => (push.hang ? new Promise(() => {}) : Promise.resolve(push.sub))),
  watchNotificationPermission: () => () => {},
}));

const SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123456",
  keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" },
};

beforeEach(() => {
  useVayShieldStore.getState().resetAllLocalData();
  useVayShieldStore.getState().setGuardianSession(null);
  confirm.mockReset();
  confirm.mockResolvedValue({
    link_id: "l1",
    guardian_alias: "a",
    borrower_display_label: "Mẹ",
    guardian_session_token: "t",
    guardian_session_expires_at: "2030-01-01T00:00:00Z",
  });
  push.support = "supported";
  push.perm = "default";
  push.sub = SUB;
  push.hang = false;
  window.localStorage.clear();
});

async function pair() {
  render(<GuardianWorkbench initialCode="K7M9P2" />);
  fireEvent.click(screen.getByRole("button", { name: /Kết nối bảo hộ/i }));
  await waitFor(() => expect(confirm).toHaveBeenCalled());
}

describe("Guardian + Web Push", () => {
  it("S2-EC44: ghép đôi gửi subscription đúng shape contract", async () => {
    await pair();
    expect(confirm.mock.calls[0][0].webpush_subscription).toEqual(SUB);
  });

  it("từ chối quyền -> webpush_subscription null, ghép đôi vẫn gọi API", async () => {
    push.sub = null;
    push.perm = "denied";
    await pair();
    expect(confirm.mock.calls[0][0].webpush_subscription).toBeNull();
  });

  it("EC-UX05: iOS chưa cài -> hiện hướng dẫn Thêm vào MH chính", async () => {
    push.support = "ios-needs-install";
    push.sub = null;
    render(<GuardianWorkbench />);
    expect(await screen.findByText(/Thêm vào MH chính/)).toBeInTheDocument();
  });

  it("thiếu VAPID key -> nói rõ chưa bật thông báo, vẫn ghép đôi với null", async () => {
    push.support = "no-vapid-key";
    push.sub = null;
    await pair();
    expect(confirm.mock.calls[0][0].webpush_subscription).toBeNull();
  });
});

describe("Guardian + Web Push: trung thực sau ghép đôi", () => {
  it("ghép đôi với null -> màn đã ghép đôi không bao giờ nói 'vẫn nhận được cảnh báo khi đóng tab'", async () => {
    push.sub = null;
    await pair();
    expect(await screen.findByText(/chưa bật cho kết nối này/i)).toBeInTheDocument();
    expect(screen.queryByText(/vẫn nhận được cảnh báo khi đóng tab/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Bật thông báo khẩn/i })).toBeNull();
  });

  it("ghép đôi với subscription -> màn đã ghép đôi hiện đã bật", async () => {
    await pair();
    expect(await screen.findByText(/Đã bật thông báo khẩn/i)).toBeInTheDocument();
  });

  it("sau reload: quyền granted + cờ đã gửi subscription -> vẫn hiện đã bật", async () => {
    push.perm = "granted";
    window.localStorage.setItem("vayshield.guardian.push-sent.l1", "1");
    useVayShieldStore.getState().setGuardianSession({
      linkId: "l1", guardianAlias: "a", borrowerDisplayLabel: "Mẹ", token: "t", expiresAt: "2030-01-01T00:00:00Z",
    });
    render(<GuardianWorkbench />);
    expect(await screen.findByText(/Đã bật thông báo khẩn/i)).toBeInTheDocument();
  });

  it("quyền bị thu hồi dù có cờ -> hiện hướng dẫn mở lại quyền, không báo đã bật", async () => {
    push.perm = "denied";
    window.localStorage.setItem("vayshield.guardian.push-sent.l1", "1");
    useVayShieldStore.getState().setGuardianSession({
      linkId: "l1", guardianAlias: "a", borrowerDisplayLabel: "Mẹ", token: "t", expiresAt: "2030-01-01T00:00:00Z",
    });
    render(<GuardianWorkbench />);
    expect(await screen.findByText(/đang bị chặn/i)).toBeInTheDocument();
    expect(screen.queryByText(/Đã bật thông báo khẩn/i)).toBeNull();
  });

  it("422 not_allowed ở endpoint -> thử lại đúng 1 lần với null", async () => {
    confirm.mockReset();
    confirm.mockRejectedValueOnce(
      Object.assign(new Error("422"), {
        status: 422,
        details: [{ field: "body.webpush_subscription.endpoint", issue: "not_allowed" }],
      })
    );
    confirm.mockResolvedValueOnce({
      link_id: "l1", guardian_alias: "a", borrower_display_label: "Mẹ",
      guardian_session_token: "t", guardian_session_expires_at: "2030-01-01T00:00:00Z",
    });
    render(<GuardianWorkbench initialCode="K7M9P2" />);
    fireEvent.click(screen.getByRole("button", { name: /Kết nối bảo hộ/i }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    expect(confirm.mock.calls[0][0].webpush_subscription).toEqual(SUB);
    expect(confirm.mock.calls[1][0].webpush_subscription).toBeNull();
    expect(await screen.findByText(/chưa bật cho kết nối này/i)).toBeInTheDocument();
  });

  it("422 lỗi khác (mã sai) -> không thử lại", async () => {
    confirm.mockReset();
    confirm.mockRejectedValue(Object.assign(new Error("sai"), { status: 422, details: [{ field: "body.pairing_code", issue: "x" }] }));
    render(<GuardianWorkbench initialCode="K7M9P2" />);
    fireEvent.click(screen.getByRole("button", { name: /Kết nối bảo hộ/i }));
    await screen.findByRole("alert");
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("push treo quá 8 giây -> vẫn ghép đôi với null", async () => {
    vi.useFakeTimers();
    try {
      push.hang = true;
      render(<GuardianWorkbench initialCode="K7M9P2" />);
      fireEvent.click(screen.getByRole("button", { name: /Kết nối bảo hộ/i }));
      await act(async () => { await vi.advanceTimersByTimeAsync(8_100); });
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(confirm.mock.calls[0][0].webpush_subscription).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("iOS chưa cài: hướng dẫn mở từ biểu tượng Màn hình chính trước khi nhập mã", async () => {
    push.support = "ios-needs-install";
    push.sub = null;
    render(<GuardianWorkbench />);
    expect(await screen.findByText(/mở từ biểu tượng đó, vào trang Người thân rồi mới nhập mã/)).toBeInTheDocument();
  });

  it("câu 'trình duyệt sẽ hỏi quyền' chỉ khi quyền là default", async () => {
    push.perm = "granted";
    render(<GuardianWorkbench />);
    await waitFor(() => expect(screen.queryByText(/trình duyệt sẽ hỏi quyền/i)).toBeNull());
    push.perm = "default";
    render(<GuardianWorkbench />);
    expect(await screen.findByText(/trình duyệt sẽ hỏi quyền/i)).toBeInTheDocument();
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const confirm = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => ({
  support: "supported" as string,
  perm: "default" as string,
  sub: null as unknown,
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
  subscribeForPush: vi.fn(async () => push.sub),
}));

const SUB = {
  endpoint: "https://push.example.com/send/abc123456",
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

  it("EC-UX15: iOS chưa cài -> hiện hướng dẫn Thêm vào MH chính", async () => {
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

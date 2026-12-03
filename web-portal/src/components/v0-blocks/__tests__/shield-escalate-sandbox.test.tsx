import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    error: (...a: unknown[]) => toastError(...a),
    success: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/lib/api-client", async (orig) => {
  const actual = await orig<typeof import("@/lib/api-client")>();
  return { ...actual, escalateShieldEmergency: vi.fn() };
});

import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { ApiClientError, escalateShieldEmergency } from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const AUTH_MSG = "Thiếu hoặc sai thông tin xác thực";

function openModal(sandbox: boolean, auth: { sandboxToken?: string } = {}) {
  useVayShieldStore.getState().resetAllLocalData();
  useVayShieldStore.setState({ sandboxMode: sandbox });
  useVayShieldStore.getState().openInterception({
    sessionId: "01945000-1111-7222-8333-444455556666",
    audioCallState: "ACTIVE_VOIP",
    screenShareDetected: false,
    reasonHeadline: "Đang có cuộc gọi lạ",
  });
  render(<ShieldInterceptionModal auth={auth} onSpeak={vi.fn()} />);
}

beforeEach(() => {
  toastError.mockClear();
  vi.mocked(escalateShieldEmergency).mockReset();
});

describe("B6 — báo khẩn trong Sandbox", () => {
  it.each([401, 403])(
    "B6: sandbox + escalate %i -> thông điệp Dùng thử, không toast lỗi xác thực",
    async (status) => {
      vi.mocked(escalateShieldEmergency).mockRejectedValue(
        new ApiClientError({ status, message: AUTH_MSG })
      );
      openModal(true, { sandboxToken: "sbx-token" });
      fireEvent.click(screen.getByRole("button", { name: /Báo khẩn cấp cho người thân/i }));
      expect(await screen.findByText(/Dùng thử \(Sandbox\)/)).toBeInTheDocument();
      expect(toastError).not.toHaveBeenCalled();
      expect(screen.queryByText(AUTH_MSG)).not.toBeInTheDocument();
    }
  );

  it("B6: cờ sandboxMode còn dính nhưng request dùng chữ ký thiết bị + 401 -> toast lỗi xác thực", async () => {
    vi.mocked(escalateShieldEmergency).mockRejectedValue(
      new ApiClientError({ status: 401, message: AUTH_MSG })
    );
    openModal(true, {});
    fireEvent.click(screen.getByRole("button", { name: /Báo khẩn cấp cho người thân/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(AUTH_MSG));
    expect(screen.queryByText(/Dùng thử \(Sandbox\)/)).not.toBeInTheDocument();
  });

  it("B6: thông điệp sandbox không bảo 'tắt Sandbox' (không có nút) mà chỉ đúng luồng ghép đôi /shield -> /guardian", async () => {
    vi.mocked(escalateShieldEmergency).mockRejectedValue(
      new ApiClientError({ status: 401, message: AUTH_MSG })
    );
    openModal(true, { sandboxToken: "sbx-token" });
    fireEvent.click(screen.getByRole("button", { name: /Báo khẩn cấp cho người thân/i }));
    const msg = await screen.findByText(/Dùng thử \(Sandbox\)/);
    expect(msg.textContent).toMatch(/\/shield/);
    expect(msg.textContent).toMatch(/\/guardian/);
    expect(msg.textContent).not.toMatch(/tắt Sandbox/i);
  });

  it("B6: chế độ thường + 401 vẫn báo lỗi xác thực", async () => {
    vi.mocked(escalateShieldEmergency).mockRejectedValue(
      new ApiClientError({ status: 401, message: AUTH_MSG })
    );
    openModal(false);
    fireEvent.click(screen.getByRole("button", { name: /Báo khẩn cấp cho người thân/i }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(AUTH_MSG));
    expect(screen.queryByText(/Dùng thử \(Sandbox\)/)).not.toBeInTheDocument();
  });
});

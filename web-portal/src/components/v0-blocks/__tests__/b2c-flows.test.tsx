import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OnboardingSheet } from "@/components/v0-blocks/onboarding-sheet";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

beforeEach(() => {
  useVayShieldStore.getState().resetAllLocalData();
  useVayShieldStore.getState().setGuardianSession(null);
});

describe("Luồng người mới mở app (OnboardingSheet)", () => {
  it("hiển thị cam kết 3 Không và cho phép Bỏ qua 1 chạm vào kiểm tra ngay", () => {
    const onCompleted = vi.fn();
    render(<OnboardingSheet open={true} onCompleted={onCompleted} />);

    expect(screen.getByText(/Không đọc hay lưu mã OTP/i)).toBeInTheDocument();
    expect(screen.getByText(/Không giữ tiền/i)).toBeInTheDocument();
    expect(screen.getByText(/Không báo số tiền vay/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Bỏ qua, kiểm tra ngay/i }));
    expect(onCompleted).toHaveBeenCalledTimes(1);
    expect(useVayShieldStore.getState().onboardingCompleted).toBe(true);
  });
});

describe("Khóa Bình Tĩnh 15 giây & Giải cứu 2 chiều (ShieldInterceptionModal)", () => {
  it("chặn đóng khi đang đếm ngược 15 giây và hiện biểu ngữ Xanh từ người thân", () => {
    useVayShieldStore.getState().setIncomingRescueCard({
      rescue_card_id: "rc-1",
      escalation_id: null,
      card_type: "STOP_TRANSFER_NOW",
      guardian_alias: "Con trai",
      message_vi: "Mẹ ơi dừng chuyển tiền ngay!",
      tts_script_vi: "Mẹ ơi dừng chuyển tiền ngay!",
    });
    useVayShieldStore.getState().openInterception({
      sessionId: "01945000-1111-7222-8333-444455556666",
      audioCallState: "ACTIVE_VOIP",
      screenShareDetected: true,
      reasonHeadline: "Đang có cuộc gọi Zalo khi mở App Ngân hàng",
    });

    render(<ShieldInterceptionModal auth={{}} onSpeak={vi.fn()} />);

    expect(screen.getByText(/Tin nhắn khẩn từ Con trai/i)).toBeInTheDocument();
    expect(screen.getByText(/Mẹ ơi dừng chuyển tiền ngay/i)).toBeInTheDocument();
    const closeBtn = screen.getByRole("button", { name: /Chờ \d+s mới đóng được/i });
    expect(closeBtn).toBeDisabled();

    // Bấm Escape không làm đóng hộp thoại khi đang khóa (EC-UX02)
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useVayShieldStore.getState().interception.open).toBe(true);
  });
});

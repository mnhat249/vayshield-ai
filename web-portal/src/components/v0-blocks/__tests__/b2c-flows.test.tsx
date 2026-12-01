import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContractAuditPanel } from "@/components/v0-blocks/contract-audit-panel";
import { FamilyGuardianCard } from "@/components/v0-blocks/family-guardian-card";
import { OnboardingSheet } from "@/components/v0-blocks/onboarding-sheet";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import type { ContractAuditState } from "@/hooks/useSseContractAudit";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const IDLE_AUDIT: ContractAuditState = {
  status: "idle",
  completedStepCount: 0,
  auditId: null,
  sanitized: null,
  vietqr: null,
  fields: null,
  verdictComputed: null,
  legalExplained: null,
  result: null,
  errorMessage: null,
  errorFallback: null,
  isRecalculating: false,
};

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

describe("Trang chủ Soi hợp đồng Progressive Disclosure (ContractAuditPanel)", () => {
  it("ở trạng thái ban đầu chỉ hiện 1 nút chính lớn và lối vào đọc miệng", () => {
    render(
      <ContractAuditPanel
        auditState={IDLE_AUDIT}
        dailyWageVnd={350_000}
        voiceAutoPlay={false}
        isSpeaking={false}
        blockedAutoplay={false}
        onRunAudit={vi.fn()}
        onRetry={vi.fn()}
        onReset={vi.fn()}
        onRecalculate={vi.fn()}
        onOpenVoiceDrawer={vi.fn()}
        onGoToShieldTab={vi.fn()}
        onSpeak={vi.fn()}
        onStopSpeak={vi.fn()}
      />
    );

    expect(
      screen.getByRole("button", { name: /Chụp \/ Chọn ảnh hợp đồng ngay/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /App vay chặn chụp ảnh/i })
    ).toBeInTheDocument();
  });

  it("hiển thị thẻ Đỏ lừa đảo phí trước kèm nút nghe lại và lối sang Cấp cứu 60p", () => {
    const redDoneState: ContractAuditState = {
      ...IDLE_AUDIT,
      status: "done",
      completedStepCount: 5,
      auditId: "audit-red-1",
      result: {
        auditId: "audit-red-1",
        sanitized: { audit_id: "audit-red-1", image_count: 1, blur_ok: true, elapsed_ms: 80 },
        vietqr: {
          found: true,
          bank_bin: "970436",
          masked_account: "****8899",
          mule_quorum_hit: true,
          preset_amount_vnd: 2_000_000,
        },
        fields: null,
        verdict: {
          verdict_code: "V_RED_ADVANCE_FEE",
          severity: "CRITICAL_RED",
          kernel_signal: "INFINITE_APR_ADVANCE_FEE_SCAM",
          apr_vn_365: null,
          apr_min_bound: null,
          apr_max_bound: null,
          ear_xirr: null,
          lost_workdays: 5.7,
          official_hotline_verify: null,
          contradictions: [],
          headline_vi: "CẢNH BÁO LỪA ĐẢO PHÍ ỨNG TRƯỚC",
          tts_voice_script: "Tuyệt đối không chuyển tiền phí trước.",
          cited_clauses: [{ code: "BLHS_2015_D174", title: "Điều 174 BLHS 2015" }],
        },
      },
    };

    render(
      <ContractAuditPanel
        auditState={redDoneState}
        dailyWageVnd={350_000}
        voiceAutoPlay={false}
        isSpeaking={false}
        blockedAutoplay={false}
        onRunAudit={vi.fn()}
        onRetry={vi.fn()}
        onReset={vi.fn()}
        onRecalculate={vi.fn()}
        onOpenVoiceDrawer={vi.fn()}
        onGoToShieldTab={vi.fn()}
        onSpeak={vi.fn()}
        onStopSpeak={vi.fn()}
      />
    );

    expect(screen.getByText(/CẢNH BÁO LỪA ĐẢO PHÍ ỨNG TRƯỚC/i)).toBeInTheDocument();
    expect(screen.getByText(/Lừa đảo phí trước \(không có lãi hợp lệ\)/i)).toBeInTheDocument();
    expect(screen.getByText(/trùng tài khoản đã bị nhiều người báo lừa đảo/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Mở Cấp cứu 60 Phút Vàng/i })).toBeInTheDocument();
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

describe("Ứng dụng PWA Người Thân Bảo Hộ (FamilyGuardianCard)", () => {
  it("tự điền mã 6 ký tự sạch từ URL và cam kết Zero-Amount", () => {
    render(<FamilyGuardianCard initialCode="k7m0i9p2" />);

    const codeInput = screen.getByLabelText(/Mã ghép đôi 6 ký tự/i) as HTMLInputElement;
    // Tự lọc bỏ ký tự dễ nhầm 0 và I
    expect(codeInput.value).toBe("K7M9P2");
    expect(screen.getByText(/KHÔNG thấy/i)).toBeInTheDocument();
  });
});

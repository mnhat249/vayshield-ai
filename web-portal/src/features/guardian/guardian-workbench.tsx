"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  BellRinging,
  CheckCircle,
  EyeSlash,
  PhoneCall,
  ShieldCheck,
  ShieldWarning,
  SignOut,
  SpinnerGap,
  WifiHigh,
  WifiSlash,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { OtpCodeBoxes } from "@/components/craft/otp-code-boxes";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import {
  confirmFamilyPairing,
  sendGuardianRescueCard,
} from "@/lib/api-client";
import { ONTOLOGY_AXIS_PLAIN_VI } from "@/lib/microcopy";
import type {
  AlertDigestPayload,
  EmergencyAlertPayload,
  RescueCardType,
} from "@/lib/sse-types";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

interface GuardianWorkbenchProps {
  initialCode?: string;
}

/**
 * Cổng Người Thân Bảo Hộ (/guardian):
 * Thiết kế siêu rõ cho bố mẹ / anh chị: 6 ô Input-OTP cực lớn + Trực chiến WebSocket
 * + 2 nút xanh khẩn cấp 64px bắn Thẻ Giải Cứu 2 chiều lên máy người vay.
 */
export function GuardianWorkbench({ initialCode = "" }: GuardianWorkbenchProps) {
  const guardianSession = useVayShieldStore((s) => s.guardianSession);
  const setGuardianSession = useVayShieldStore((s) => s.setGuardianSession);

  const [pairingCode, setPairingCode] = useState(
    initialCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)
  );
  const [fallbackContact, setFallbackContact] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [activeAlert, setActiveAlert] = useState<EmergencyAlertPayload | null>(null);
  const [staleDigest, setStaleDigest] = useState<AlertDigestPayload | null>(null);
  const [isSendingRescue, setIsSendingRescue] = useState(false);
  const [rescueDeliveredAt, setRescueDeliveredAt] = useState<string | null>(null);

  const { speak } = useVietnameseVoice();

  useEffect(() => {
    if (initialCode && !pairingCode) {
      setPairingCode(initialCode.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
    }
  }, [initialCode, pairingCode]);

  const { status: wsStatus, reconnectNow } = useGuardianWebSocket({
    role: "GUARDIAN",
    enabled: Boolean(guardianSession?.token),
    guardianToken: guardianSession?.token ?? null,
    onEmergencyAlert: (alert) => {
      setActiveAlert(alert);
      setRescueDeliveredAt(null);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([300, 150, 300, 150, 500]);
      }
      const label = alert.borrower_display_label || "Người thân của bạn";
      toast.error(`KHẨN CẤP! ${label} có dấu hiệu đang bị lừa đảo chuyển tiền!`, {
        duration: 15_000,
      });
      void speak(
        `Cảnh báo khẩn cấp! ${label} có dấu hiệu đang bị gọi điện lừa chuyển tiền. Hãy bấm nút gửi thẻ giải cứu và gọi ngay cho người thân.`,
        { force: true }
      );
    },
    onAlertDigest: (digest) => setStaleDigest(digest),
  });

  const handleConfirmPair = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pairingCode.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setPairError("Vui lòng nhập đủ 6 ký tự mã ghép đôi.");
      return;
    }
    setIsConfirming(true);
    setPairError(null);
    try {
      const contactValue = fallbackContact.trim();
      const res = await confirmFamilyPairing({
        pairing_code: cleaned,
        consent_accepted: true,
        webpush_subscription: null,
        fallback_contact: contactValue
          ? {
              channel: contactValue.includes("@") ? "EMAIL" : "SMS",
              value: contactValue,
            }
          : null,
      });
      setGuardianSession({
        linkId: res.link_id,
        guardianAlias: res.guardian_alias,
        borrowerDisplayLabel: res.borrower_display_label ?? null,
        token: res.guardian_session_token,
        expiresAt: res.guardian_session_expires_at,
      });
      toast.success("Kết nối bảo hộ thành công! Bạn đã sẵn sàng bảo vệ người thân.");
    } catch (err) {
      setPairError(
        err instanceof Error
          ? err.message
          : "Mã ghép đôi chưa khớp hoặc đã quá 10 phút. Nhờ người thân tạo mã mới nhé."
      );
    } finally {
      setIsConfirming(false);
    }
  };

  const handleSendRescue = async (cardType: RescueCardType) => {
    if (!guardianSession?.token) return;
    setIsSendingRescue(true);
    try {
      await sendGuardianRescueCard(guardianSession.token, {
        card_type: cardType,
        escalation_id: activeAlert?.escalation_id ?? null,
      });
      const nowStr = new Date().toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setRescueDeliveredAt(nowStr);
      toast.success("Đã bắn Thẻ Giải Cứu lên màn hình máy người thân!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa gửi được Thẻ Giải Cứu.");
    } finally {
      setIsSendingRescue(false);
    }
  };

  // Trạng thái 1: Nhập 6 ô Input-OTP lớn
  if (!guardianSession) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="surface-paper rounded-3xl p-6 sm:p-8 space-y-6"
      >
        <div className="text-center space-y-2">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#E7F3F1] text-[#0B4F4A]">
            <ShieldCheck size={32} weight="duotone" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Nhập mã 6 ký tự từ người thân
          </h1>
          <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
            Kết nối để nhận báo động kịp thời nếu người thân gặp cuộc gọi lừa đảo chuyển tiền.
          </p>
        </div>

        <form onSubmit={handleConfirmPair} className="space-y-5">
          <div className="space-y-3">
            <OtpCodeBoxes
              value={pairingCode}
              onChange={(val) => {
                setPairingCode(val);
                setPairError(null);
              }}
              disabled={isConfirming}
            />
            {pairError && (
              <p className="text-center text-sm font-bold text-[#C83E2B]" role="alert">
                {pairError}
              </p>
            )}
          </div>

          <label className="block space-y-1.5 text-xs font-bold text-foreground">
            <span>Số điện thoại / Email dự phòng (không bắt buộc — phòng khi tắt mạng)</span>
            <input
              type="text"
              value={fallbackContact}
              onChange={(e) => setFallbackContact(e.target.value)}
              placeholder="VD: 0912345678 hoặc email@example.com"
              className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 text-sm font-medium focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
            />
          </label>

          <div className="flex items-start gap-2.5 rounded-2xl border border-[#B2E0CE] bg-[#ECF8F3]/70 p-3.5 text-xs leading-relaxed text-foreground">
            <EyeSlash size={18} weight="duotone" className="mt-0.5 shrink-0 text-[#157F5C]" />
            <span>
              <strong>Cam kết tôn trọng riêng tư:</strong> Bạn chỉ nhận báo động khi có dấu hiệu lừa
              đảo, tuyệt đối không thấy số tiền vay hay lịch sử giao dịch của người thân.
            </span>
          </div>

          <button
            type="submit"
            disabled={isConfirming || pairingCode.length < 6}
            className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B4F4A] px-5 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-[#083D39] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isConfirming ? (
              <>
                <SpinnerGap size={20} weight="bold" className="animate-spin" />
                Đang xác nhận ghép đôi...
              </>
            ) : (
              <>
                <CheckCircle size={20} weight="fill" />
                Kết nối bảo hộ ngay
              </>
            )}
          </button>
        </form>
      </motion.section>
    );
  }

  // Trạng thái 2 & 3: Màn hình Trực Chiến & Báo Động SOS 2 Chiều
  const borrowerName = guardianSession.borrowerDisplayLabel || "Người thân";

  return (
    <div className="space-y-5">
      {/* Thanh trạng thái kết nối trực tiếp (OpenStatus style) */}
      <div className="surface-paper flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-xl",
              wsStatus === "connected"
                ? "bg-[#ECF8F3] text-[#157F5C]"
                : "bg-[#FEF6EB] text-[#B45309]"
            )}
          >
            {wsStatus === "connected" ? (
              <WifiHigh size={22} weight="duotone" />
            ) : (
              <WifiSlash size={22} weight="duotone" />
            )}
          </span>
          <div>
            <p className="text-sm font-extrabold text-foreground">
              Đang bảo hộ: {borrowerName}
            </p>
            <p className="text-xs font-medium text-muted-foreground">
              {wsStatus === "connected"
                ? "Kênh báo động tức thì đang trực tuyến"
                : "Đang kết nối lại kênh trực tuyến..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {wsStatus !== "connected" && (
            <button
              type="button"
              onClick={reconnectNow}
              className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs font-bold text-[#0B4F4A] hover:bg-secondary"
            >
              Kết nối lại
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setGuardianSession(null);
              setActiveAlert(null);
              toast.info("Đã ngắt phiên bảo hộ trên máy này.");
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-white px-3 py-1.5 text-xs font-bold text-muted-foreground hover:text-[#C83E2B]"
          >
            <SignOut size={15} weight="bold" />
            Thoát
          </button>
        </div>
      </div>

      {/* Màn hình SOS đỏ khi có cảnh báo khẩn */}
      {activeAlert ? (
        <motion.section
          initial={{ scale: 0.98, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="rounded-3xl border-2 border-[#C83E2B] bg-[#FDF2F0] p-6 space-y-4 shadow-md"
        >
          <div className="flex items-start gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#C83E2B] text-white">
              <BellRinging size={28} weight="fill" />
            </div>
            <div>
              <span className="inline-flex rounded-full bg-[#C83E2B] px-3 py-0.5 text-xs font-extrabold text-white">
                BÁO ĐỘNG KHẨN CẤP
              </span>
              <h2 className="mt-2 text-xl font-extrabold text-foreground">
                {activeAlert.headline_vi ||
                  `${borrowerName} có dấu hiệu đang bị gọi điện lừa chuyển tiền!`}
              </h2>
              <p className="mt-1 text-sm text-foreground/85">{activeAlert.body_vi}</p>
            </div>
          </div>

          {activeAlert.detected_axes && activeAlert.detected_axes.length > 0 && (
            <div className="rounded-2xl border border-[#F2C3BB] bg-white p-3.5 space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#C83E2B]">
                Dấu hiệu hệ thống vừa phát hiện:
              </p>
              <ul className="space-y-1 text-xs font-medium text-foreground">
                {activeAlert.detected_axes.map((axis) => (
                  <li key={axis}>• {ONTOLOGY_AXIS_PLAIN_VI[axis] || axis}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 pt-1">
            <button
              type="button"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("CALL_ME_NOW")}
              className="inline-flex h-16 items-center justify-center gap-2.5 rounded-2xl bg-[#157F5C] px-5 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-[#11694B] disabled:opacity-60"
            >
              <PhoneCall size={24} weight="fill" />
              BẮN THẺ XANH: &ldquo;DỪNG LẠI NGAY — GỌI CHO CON!&rdquo;
            </button>
            <button
              type="button"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("STOP_TRANSFER_NOW")}
              className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[#0B4F4A] bg-white px-5 text-sm font-extrabold text-[#0B4F4A] transition-colors hover:bg-[#E7F3F1] disabled:opacity-60"
            >
              <ShieldWarning size={20} weight="duotone" />
              Gửi thẻ: &ldquo;Tuyệt đối KHÔNG chuyển tiền, chờ con kiểm tra&rdquo;
            </button>
          </div>
        </motion.section>
      ) : (
        /* Trạng thái An Tâm + Nút bắn Thẻ Giải Cứu chủ động bất cứ lúc nào */
        <section className="surface-paper rounded-3xl p-6 space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#ECF8F3] text-[#157F5C]">
              <ShieldCheck size={28} weight="duotone" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-foreground">
                Hiện tại mọi thứ đang an toàn
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Giữ tab này mở hoặc lưu ra màn hình chính. Ngay khi {borrowerName} gặp cuộc gọi khả
                nghi, chuông báo sẽ vang lên tại đây. Bạn cũng có thể chủ động bắn Thẻ Giải Cứu bất
                cứ lúc nào:
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("CALL_ME_NOW")}
              className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl bg-[#0B4F4A] px-4 text-sm font-extrabold text-white transition-colors hover:bg-[#083D39] disabled:opacity-60"
            >
              <PhoneCall size={18} weight="fill" />
              Nhắc {borrowerName} gọi lại ngay
            </button>
            <button
              type="button"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("STOP_TRANSFER_NOW")}
              className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl border border-border bg-white px-4 text-sm font-bold text-foreground transition-colors hover:bg-secondary disabled:opacity-60"
            >
              <ShieldCheck size={18} weight="duotone" className="text-[#157F5C]" />
              Nhắc: Đừng vội chuyển tiền
            </button>
          </div>

          {rescueDeliveredAt && (
            <div className="flex items-center gap-2 rounded-xl border border-[#B2E0CE] bg-[#ECF8F3] px-3.5 py-2.5 text-xs font-bold text-[#157F5C]">
              <CheckCircle size={16} weight="fill" />
              Đã bắn Thẻ Giải Cứu thành công lúc {rescueDeliveredAt} tới máy của {borrowerName}!
            </div>
          )}

          {staleDigest && (
            <div className="rounded-xl border border-[#F3CFA3] bg-[#FEF6EB] p-3.5 text-xs text-foreground">
              <strong>Tóm tắt sự kiện gần nhất:</strong> {staleDigest.summary_vi}
            </div>
          )}
        </section>
      )}

      <p className="text-center text-xs text-muted-foreground">
        Cần hỗ trợ khẩn cho người thân?{" "}
        <Link href="/triage" className="font-bold text-[#0B4F4A] underline-offset-2 hover:underline">
          Mở Cấp cứu 60 Phút Vàng →
        </Link>
      </p>
    </div>
  );
}

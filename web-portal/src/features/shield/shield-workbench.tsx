"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { motion } from "motion/react";
import {
  ArrowSquareOut,
  CheckCircle,
  Copy,
  EyeSlash,
  LockKey,
  ShieldCheck,
  ShieldWarning,
  SpinnerGap,
  Trash,
  UsersThree,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  armShield24h,
  initFamilyPairing,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

/**
 * Chặng 3: Khiên Bảo Vệ 24h & Mời Người Thân (Zero-Amount).
 * - Bật Khiên 1 chạm mượt mà (không còn lỗi Redis 503 nhờ StateBackend Phase U1).
 * - Hiển thị minh họa rõ ràng cam kết Không lộ số tiền với người thân.
 */
export function ShieldWorkbench() {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const shieldExpiresAt = useVayShieldStore((s) => s.shieldExpiresAt);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);

  const setShieldArmed = useVayShieldStore((s) => s.setShieldArmed);
  const setLinkedGuardian = useVayShieldStore((s) => s.setLinkedGuardian);
  const setConsents = useVayShieldStore((s) => s.setConsents);
  const openInterception = useVayShieldStore((s) => s.openInterception);

  const auth: BorrowerAuthOptions = { dailyWageVnd, consents };

  const [isArming, setIsArming] = useState(false);
  const [guardianAlias, setGuardianAlias] = useState("Con trai");
  const [borrowerLabel, setBorrowerLabel] = useState("Mẹ");
  const [isCreatingCode, setIsCreatingCode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const isShieldActive =
    Boolean(shieldSessionId) &&
    hsmState !== "S0_IDLE" &&
    (!shieldExpiresAt || new Date(shieldExpiresAt).getTime() > Date.now());

  useEffect(() => {
    if (!linkedGuardian?.pairingCode) {
      setQrDataUrl(null);
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const pairUrl = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0B4F4A", light: "#FFFFFF" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [linkedGuardian?.pairingCode]);

  const handleArmShield = async () => {
    setIsArming(true);
    try {
      const eventId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `web-arm-${crypto.randomUUID()}`
          : `web-arm-${Date.now()}`;
      const res = await armShield24h(
        {
          fiber_key: "default",
          trigger_origin: "STATION_3_NOTIF",
          amount_bucket_tier: "TIER_10M_30M",
          disbursement_at: new Date().toISOString(),
          shield_duration_hours: 24,
          client_event_id: eventId,
        },
        auth
      );
      setShieldArmed({
        sessionId: res.session_id,
        expiresAt: res.shield_expires_at,
        hsmState: res.hsm_state,
      });
      toast.success("Đã bật Khiên Bảo Vệ 24 Giờ thành công!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa bật được Khiên 24h, vui lòng thử lại."
      );
    } finally {
      setIsArming(false);
    }
  };

  const handleCreatePairCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianAlias.trim()) {
      toast.error("Vui lòng nhập tên gọi người thân (VD: Con trai, Chị gái).");
      return;
    }
    setIsCreatingCode(true);
    try {
      const res = await initFamilyPairing(
        {
          guardian_alias: guardianAlias.trim(),
          borrower_display_label: borrowerLabel.trim() || "Mẹ",
        },
        auth
      );
      setConsents({ ...consents, family_link: true });
      setLinkedGuardian({
        linkId: res.link_id,
        guardianAlias: guardianAlias.trim(),
        borrowerDisplayLabel: borrowerLabel.trim() || "Mẹ",
        pairingCode: res.pairing_code,
        qrPayload: res.qr_payload,
        expiresAt: res.expires_at,
        confirmed: false,
      });
      toast.success("Đã tạo mã 6 ký tự! Hãy gửi cho người thân trong 10 phút.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa tạo được mã ghép đôi, vui lòng thử lại."
      );
    } finally {
      setIsCreatingCode(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!linkedGuardian) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const url = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    const message = `Mở link này để nhận cảnh báo khẩn nếu ${linkedGuardian.borrowerDisplayLabel} gặp cuộc gọi lừa đảo (không lộ số tiền vay): ${url} — Mã 6 ký tự: ${linkedGuardian.pairingCode}`;
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Đã sao chép lời mời gửi qua Zalo / tin nhắn!");
    } catch {
      toast.info(`Mã ghép đôi của bạn: ${linkedGuardian.pairingCode}`);
    }
  };

  const expiresDisplay = shieldExpiresAt
    ? new Date(shieldExpiresAt).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Tiêu đề chặng */}
      <section className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1 text-xs font-bold text-[#0B4F4A]">
          <ShieldCheck size={15} weight="duotone" />
          Chặng 3 · Bảo vệ sau khi nhận giải ngân
        </span>
        <h1 className="text-2xl sm:text-[30px] font-extrabold tracking-tight text-foreground leading-tight">
          Khiên Bảo Vệ 24 Giờ &amp; Người Thân Đồng Hành
        </h1>
        <p className="text-sm sm:text-base leading-relaxed text-muted-foreground">
          Kẻ lừa đảo thường gọi điện giả danh nhân viên ngân hàng ngay trong 24 giờ sau khi bạn nhận
          tiền vay để dụ chuyển ngược lại. Khiên 24h sẽ tự động bật lớp bình tĩnh 15 giây và báo
          người thân kịp thời.
        </p>
      </section>

      {/* Thẻ 1: Trạng thái Khiên 24h */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "surface-paper overflow-hidden rounded-3xl border-2 p-5 sm:p-6 transition-colors",
          isShieldActive ? "border-[#B2E0CE] bg-[#ECF8F3]/45" : "border-border bg-card"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "flex size-13 shrink-0 items-center justify-center rounded-2xl",
                isShieldActive ? "bg-[#157F5C] text-white" : "bg-[#E7F3F1] text-[#0B4F4A]"
              )}
            >
              <ShieldCheck size={28} weight="duotone" />
            </div>
            <div>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-extrabold",
                  isShieldActive
                    ? "bg-[#157F5C] text-white"
                    : "bg-[#F1EDE4] text-muted-foreground"
                )}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    isShieldActive ? "bg-white animate-pulse" : "bg-muted-foreground"
                  )}
                />
                {isShieldActive ? "Đang bật bảo vệ 24 giờ" : "Chưa bật Khiên"}
              </span>
              <h2 className="mt-2 text-lg sm:text-xl font-extrabold text-foreground">
                {isShieldActive
                  ? "Khiên 24h đang canh gác giao dịch bất thường cho bạn"
                  : "Bật Khiên 24h chỉ bằng 1 chạm"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isShieldActive && expiresDisplay
                  ? `Có hiệu lực liên tục tới ${expiresDisplay}. Tự động kích hoạt Khóa Bình Tĩnh 15 giây nếu có cuộc gọi lạ khi bạn mở chuyển tiền.`
                  : "Không can thiệp mật khẩu hay giữ tiền ngân hàng — chỉ bật lớp nhắc bình tĩnh và gửi tín hiệu khẩn cho gia đình."}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={isArming}
            onClick={() => void handleArmShield()}
            className={cn(
              "inline-flex h-12 flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-6 text-sm font-extrabold text-white shadow-xs transition-colors disabled:opacity-60",
              isShieldActive
                ? "bg-[#157F5C] hover:bg-[#11694B]"
                : "bg-[#0B4F4A] hover:bg-[#083D39]"
            )}
          >
            {isArming ? (
              <>
                <SpinnerGap size={18} weight="bold" className="animate-spin" />
                Đang bật Khiên...
              </>
            ) : isShieldActive ? (
              <>
                <CheckCircle size={18} weight="fill" />
                Gia hạn thêm 24 giờ
              </>
            ) : (
              <>
                <ShieldCheck size={20} weight="fill" />
                Bật Khiên Bảo Vệ 24 Giờ Ngay
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              openInterception({
                sessionId: shieldSessionId ?? "preview-calm-session",
                audioCallState: "ACTIVE_VOIP",
                screenShareDetected: false,
                reasonHeadline:
                  "Phát hiện bạn mở chuyển tiền khi đang nghe cuộc gọi lạ ngay sau khi nhận vay",
              })
            }
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-bold text-foreground transition-colors hover:bg-secondary"
          >
            <ShieldWarning size={18} weight="duotone" className="text-[#B45309]" />
            Xem thử Khóa Bình Tĩnh 15s
          </button>
        </div>
      </motion.section>

      {/* Thẻ 2: Ghép đôi Người thân Zero-Amount */}
      <section id="family" className="surface-paper rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3.5 border-b border-border pb-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#E7F3F1] text-[#0B4F4A]">
            <UsersThree size={26} weight="duotone" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-foreground">
              Mời Người Thân Để Mắt Giúp (Tuyệt đối không lộ số tiền)
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Khi phát hiện cuộc gọi lừa đảo, người thân nhận báo động để gọi điện ngăn kịp — nhưng
              không bao giờ thấy bạn vay bao nhiêu hay vay ở đâu.
            </p>
          </div>
        </div>

        {/* Minh họa trực quan Zero-Amount để người mới hoàn toàn yên tâm */}
        <div className="rounded-2xl border border-[#B2E0CE] bg-[#ECF8F3]/60 p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#157F5C]">
            <EyeSlash size={16} weight="duotone" />
            Tin nhắn thực tế người thân sẽ nhận được
          </p>
          <div className="mt-2 rounded-xl border border-border bg-white p-3 text-xs leading-relaxed text-foreground">
            &ldquo;<strong>[VayShield Khẩn]</strong> {borrowerLabel || "Người thân của bạn"} đang có
            dấu hiệu gặp cuộc gọi thúc ép chuyển tiền. Hãy gọi điện hỏi thăm ngay!{" "}
            <span className="text-muted-foreground">(Số tiền vay: ĐÃ ẨN HOÀN TOÀN)</span>&rdquo;
          </div>
        </div>

        {!linkedGuardian ? (
          <form onSubmit={handleCreatePairCode} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="space-y-1.5 text-xs font-bold text-foreground">
                <span>Bạn muốn mời ai? (VD: Con trai, Chồng, Chị gái)</span>
                <input
                  type="text"
                  value={guardianAlias}
                  onChange={(e) => setGuardianAlias(e.target.value)}
                  maxLength={40}
                  placeholder="Con trai"
                  className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 text-sm font-semibold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                />
              </label>

              <label className="space-y-1.5 text-xs font-bold text-foreground">
                <span>Tên hiển thị của bạn trên máy người thân</span>
                <input
                  type="text"
                  value={borrowerLabel}
                  onChange={(e) => setBorrowerLabel(e.target.value)}
                  maxLength={40}
                  placeholder="Mẹ"
                  className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 text-sm font-semibold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={isCreatingCode}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0B4F4A] px-5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#083D39] disabled:opacity-60"
            >
              {isCreatingCode ? (
                <>
                  <SpinnerGap size={18} weight="bold" className="animate-spin" />
                  Đang tạo mã ghép đôi 6 ký tự...
                </>
              ) : (
                <>
                  <LockKey size={18} weight="duotone" />
                  Tạo mã 6 ký tự &amp; mã QR mời người thân
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4 rounded-2xl border border-border bg-[#FAF8F4] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
                  Đã tạo mã ghép đôi với {linkedGuardian.guardianAlias}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Mã có hiệu lực 10 phút · Tối đa 3 lần nhập sai để chống dò mã
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLinkedGuardian(null);
                  toast.info("Đã hủy mã ghép đôi hiện tại.");
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-white px-3 text-xs font-bold text-[#C83E2B] hover:bg-[#FDF2F0]"
              >
                <Trash size={14} weight="bold" />
                Hủy liên kết
              </button>
            </div>

            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
              {qrDataUrl && (
                <div className="shrink-0 rounded-2xl border border-border bg-white p-3 shadow-2xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt="Mã QR ghép đôi người thân"
                    className="size-36 rounded-lg"
                  />
                </div>
              )}

              <div className="flex-1 space-y-3 text-center sm:text-left">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Mã 6 ký tự gửi người thân
                </p>
                <div className="flex items-center justify-center sm:justify-start gap-1.5">
                  {linkedGuardian.pairingCode.split("").map((char, idx) => (
                    <span
                      key={idx}
                      className="flex h-12 w-10 items-center justify-center rounded-xl border-2 border-[#0B4F4A]/35 bg-white tabular-nums-mono text-xl font-extrabold text-[#0B4F4A]"
                    >
                      {char}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0B4F4A] px-4 text-xs font-bold text-white hover:bg-[#083D39]"
                  >
                    <Copy size={16} weight="duotone" />
                    Chép lời mời gửi Zalo
                  </button>
                  <Link
                    href={`/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-white px-4 text-xs font-bold text-foreground hover:bg-secondary"
                  >
                    <ArrowSquareOut size={16} weight="duotone" className="text-[#0B4F4A]" />
                    Mở thử trang Người thân
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

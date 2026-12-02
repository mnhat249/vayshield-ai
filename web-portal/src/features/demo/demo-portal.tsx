"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Buildings,
  CheckCircle,
  Flask,
  PhoneIncoming,
  ShieldCheck,
  SpinnerGap,
  UsersThree,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import { createSandboxSession, simulateSandboxEvent } from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

/**
 * Cổng Trình Diễn Giám Khảo Độc Lập (/demo):
 * Tách hẳn khỏi thanh tiêu đề người dân (xóa công tắc "Dùng thử" gây hiểu nhầm trên trang chủ).
 */
export function DemoPortal() {
  const sandboxToken = useVayShieldStore((s) => s.sandboxToken);
  const activateSandbox = useVayShieldStore((s) => s.activateSandbox);
  const setHsmState = useVayShieldStore((s) => s.setHsmState);
  const openInterception = useVayShieldStore((s) => s.openInterception);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);

  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState({ s1: false, s2: false, s3: false });

  const { speak } = useVietnameseVoice({ sandboxToken });

  const ensureSandbox = async (): Promise<string> => {
    if (sandboxToken) return sandboxToken;
    const res = await createSandboxSession(null);
    activateSandbox({
      token: res.sandbox_session_token,
      namespace: res.sandbox_namespace,
      tier: res.tier,
    });
    return res.sandbox_session_token;
  };

  const runStation3AttackSimulation = async () => {
    setBusyStep("station3");
    try {
      const token = await ensureSandbox();
      await simulateSandboxEvent(token, {
        event_type: "BANK_DISBURSEMENT_NOTIF",
        params: { amount_bucket_tier: "TIER_10M_30M", fiber_key: "default" },
      });
      await simulateSandboxEvent(token, {
        event_type: "INCOMING_SCAM_CALL",
        params: { call_state: "ACTIVE_VOIP", screen_share: true, fiber_key: "default" },
      });
      const res = await simulateSandboxEvent(token, {
        event_type: "BANK_APP_OPENED",
        params: { fiber_key: "default" },
      });
      setHsmState(res.resulting_hsm_state);
      setDoneSteps((p) => ({ ...p, s2: true }));
      openInterception({
        sessionId: shieldSessionId ?? res.event_id,
        audioCallState: "ACTIVE_VOIP",
        screenShareDetected: true,
        reasonHeadline:
          "Mô phỏng thực chiến: Mở app ngân hàng trong lúc đang nghe cuộc gọi Zalo + chia sẻ màn hình ngay sau khi nhận giải ngân!",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa kết nối được Backend Sandbox.");
    } finally {
      setBusyStep(null);
    }
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-[#0B4F4A] hover:underline"
          >
            ← Quay về ứng dụng Người vay
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F3CFA3] bg-[#FEF6EB] px-3 py-1 text-xs font-extrabold text-[#B45309]">
            <Flask size={15} weight="duotone" />
            Sandbox Cô Lập · Không ảnh hưởng dữ liệu thật
          </span>
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
            Kịch Bản Trình Diễn 3 Bước Cho Ban Giám Khảo
          </h1>
          <p className="text-base text-muted-foreground">
            Mỗi bước bên dưới đều chạy xuyên qua lõi thật của VayShield AI (Hạt nhân toán tài chính,
            Máy trạng thái Khiên 24h, WebSocket giải cứu 2 chiều và Đồ thị Pre-SIMO).
          </p>
        </header>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Bước 1 */}
          <div className="surface-paper flex flex-col justify-between rounded-3xl p-5 space-y-4">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F3F1] px-2.5 py-0.5 text-xs font-extrabold text-[#0B4F4A]">
                {doneSteps.s1 ? <CheckCircle size={14} weight="fill" /> : null}
                Bước 1 · Trạm 2
              </span>
              <h2 className="text-lg font-extrabold text-foreground">
                Soi hợp đồng 1 chạm &amp; Số lăn APR thật
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Trên trang chủ có sẵn 3 thẻ tình huống thực tế (App cắt phế 35%, Mạo danh FE Credit,
                Vietcombank minh bạch) chạy SSE 5 pha thật trong &lt; 300ms.
              </p>
            </div>
            <Link
              href="/"
              onClick={() => setDoneSteps((p) => ({ ...p, s1: true }))}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#0B4F4A] px-4 text-xs font-extrabold text-white hover:bg-[#083D39]"
            >
              Mở trang chủ &amp; bấm mẫu thử
              <ArrowRight size={15} weight="bold" />
            </Link>
          </div>

          {/* Bước 2 */}
          <div className="surface-paper flex flex-col justify-between rounded-3xl p-5 space-y-4">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF6EB] px-2.5 py-0.5 text-xs font-extrabold text-[#B45309]">
                {doneSteps.s2 ? <CheckCircle size={14} weight="fill" /> : null}
                Bước 2 · Trạm 3
              </span>
              <h2 className="text-lg font-extrabold text-foreground">
                Mô phỏng bẫy gọi Zalo + Khóa Bình Tĩnh 15s
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Kích hoạt chuỗi sự kiện: Nhận giải ngân → Cuộc gọi Zalo + Chia sẻ màn hình → Mở App
                Ngân hàng để bật ngay màn hình Khóa Bình Tĩnh 15 giây.
              </p>
            </div>
            <button
              type="button"
              disabled={busyStep === "station3"}
              onClick={() => void runStation3AttackSimulation()}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-4 text-xs font-extrabold text-white hover:bg-[#92400E] disabled:opacity-60"
            >
              {busyStep === "station3" ? (
                <>
                  <SpinnerGap size={16} weight="bold" className="animate-spin" />
                  Đang kích hoạt...
                </>
              ) : (
                <>
                  <PhoneIncoming size={16} weight="duotone" />
                  Bắn kịch bản lừa đảo ngay
                </>
              )}
            </button>
          </div>

          {/* Bước 3 */}
          <div className="surface-paper flex flex-col justify-between rounded-3xl p-5 space-y-4">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECF8F3] px-2.5 py-0.5 text-xs font-extrabold text-[#157F5C]">
                Bước 3 · Gia đình &amp; B2B
              </span>
              <h2 className="text-lg font-extrabold text-foreground">
                Giải cứu 2 chiều &amp; Fraud Ops Studio
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Kiểm chứng ghép 6 ô Input-OTP ở Cổng Người Thân hoặc mở màn hình tối Pre-SIMO cho
                ngân hàng chỉ bằng 1 chạm.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/guardian"
                className="inline-flex h-11 items-center justify-center gap-1 rounded-xl border border-border bg-white px-3 text-xs font-bold text-foreground hover:bg-secondary"
              >
                <UsersThree size={15} weight="duotone" className="text-[#0B4F4A]" />
                /guardian
              </Link>
              <Link
                href="/workspace"
                className="inline-flex h-11 items-center justify-center gap-1 rounded-xl bg-[#14171A] px-3 text-xs font-bold text-white hover:bg-[#262B34]"
              >
                <Buildings size={15} weight="duotone" className="text-[#2DD4BF]" />
                /workspace
              </Link>
            </div>
          </div>
        </div>

        <div className="surface-paper flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-2 font-semibold text-foreground">
            <ShieldCheck size={18} weight="duotone" className="text-[#0B4F4A]" />
            Tài liệu OpenAPI tương tác &amp; Schema SSE/WebSocket:
          </span>
          <div className="flex items-center gap-3">
            <Link href="/developers" className="font-bold text-[#0B4F4A] hover:underline">
              Mở Developers Portal (/developers) →
            </Link>
            <Link href="/shield" className="font-bold text-[#0B4F4A] hover:underline">
              Mở Khiên 24h (/shield) →
            </Link>
          </div>
        </div>
      </div>

      <ShieldInterceptionModal auth={{ sandboxToken }} onSpeak={speak} />
    </div>
  );
}

"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  FlaskConical,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { JudgeSandboxSheet } from "@/components/sandbox/judge-sandbox-sheet";
import { BottomNav } from "@/components/v0-blocks/bottom-nav";
import { ContractAuditPanel } from "@/components/v0-blocks/contract-audit-panel";
import { FamilyPairingPanel } from "@/components/v0-blocks/family-pairing-drawer";
import {
  OnboardingSheet,
  PrivacySettingsDrawer,
} from "@/components/v0-blocks/onboarding-sheet";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { VoiceTermsDrawer } from "@/components/v0-blocks/voice-terms-drawer";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useSseContractAudit } from "@/hooks/useSseContractAudit";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import {
  createSandboxSession,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

function BorrowerHomeContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "shield" ? "shield" : "audit";
  const wantsSandboxFromUrl = searchParams.get("sandbox") === "1";
  const vipFromUrl = searchParams.get("vip");

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<"audit" | "shield">(initialTab);
  const [voiceDrawerOpen, setVoiceDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isTogglingSandbox, setIsTogglingSandbox] = useState(false);

  const onboardingCompleted = useVayShieldStore((s) => s.onboardingCompleted);
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const voiceAutoPlay = useVayShieldStore((s) => s.voiceAutoPlay);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);
  const incomingRescueCard = useVayShieldStore((s) => s.incomingRescueCard);

  const sandboxMode = useVayShieldStore((s) => s.sandboxMode);
  const sandboxToken = useVayShieldStore((s) => s.sandboxToken);
  const activateSandbox = useVayShieldStore((s) => s.activateSandbox);
  const deactivateSandbox = useVayShieldStore((s) => s.deactivateSandbox);
  const setSandboxDrawerOpen = useVayShieldStore((s) => s.setSandboxDrawerOpen);
  const setIncomingRescueCard = useVayShieldStore((s) => s.setIncomingRescueCard);
  const openInterception = useVayShieldStore((s) => s.openInterception);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (searchParams.get("tab") === "shield") {
      setActiveTab("shield");
    }
  }, [searchParams]);

  // Tự kích hoạt Sandbox Mode nếu giám khảo mở link ?sandbox=1&vip=... từ Tờ A4
  useEffect(() => {
    if (!mounted || !wantsSandboxFromUrl || sandboxMode) return;
    setIsTogglingSandbox(true);
    createSandboxSession(vipFromUrl)
      .then((res) => {
        activateSandbox({
          token: res.sandbox_session_token,
          namespace: res.sandbox_namespace,
          tier: res.tier,
        });
      })
      .catch(() => {
        toast.error("Chưa kết nối được máy chủ để bật chế độ Dùng thử.");
      })
      .finally(() => setIsTogglingSandbox(false));
  }, [activateSandbox, mounted, sandboxMode, vipFromUrl, wantsSandboxFromUrl]);

  const auth: BorrowerAuthOptions = useMemo(
    () => ({
      sandboxToken: sandboxMode ? sandboxToken : null,
      dailyWageVnd,
      consents,
    }),
    [consents, dailyWageVnd, sandboxMode, sandboxToken]
  );

  const { state: auditState, runAudit, retryLast, recalculate, setVoiceResult, reset } =
    useSseContractAudit(auth);
  const { speak, stop, isSpeaking, blockedAutoplay } = useVietnameseVoice(auth);

  // Kênh WebSocket 2 chiều nhận Thẻ Giải cứu từ Người thân (khi đã bật Khiên hoặc đã ghép đôi)
  const shouldConnectBorrowerWs =
    mounted && !sandboxMode && (Boolean(linkedGuardian) || Boolean(shieldSessionId));

  const { status: wsStatus } = useGuardianWebSocket({
    role: "BORROWER",
    enabled: shouldConnectBorrowerWs,
    borrowerAuth: auth,
    onRescueCard: (card) => {
      setIncomingRescueCard(card);
      toast.success(`Tin nhắn khẩn từ ${card.guardian_alias}: ${card.message_vi}`, {
        duration: 10_000,
      });
      void speak(card.tts_script_vi || card.message_vi, { force: true });
    },
    onEscalationAck: (ack) => {
      toast.success(ack.message_vi);
    },
    onEscalationFallback: (fb) => {
      toast.info(fb.message_vi);
    },
  });

  const handleToggleSandbox = async (checked: boolean) => {
    if (!checked) {
      deactivateSandbox();
      reset();
      toast.info("Đã trở về chế độ Sản phẩm Thật.");
      return;
    }
    setIsTogglingSandbox(true);
    try {
      const res = await createSandboxSession(vipFromUrl);
      activateSandbox({
        token: res.sandbox_session_token,
        namespace: res.sandbox_namespace,
        tier: res.tier,
      });
      toast.success("Đã bật Chế độ Dùng thử Giám khảo!");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không kết nối được Backend để bật chế độ Dùng thử."
      );
    } finally {
      setIsTogglingSandbox(false);
    }
  };

  const handleLoadSampleImage = useCallback(
    async (sampleUrl: string, sampleId: string, fileName: string) => {
      setActiveTab("audit");
      const res = await fetch(sampleUrl);
      if (!res.ok) {
        throw new Error("Không tải được ảnh mẫu từ thư mục public/sandbox-samples.");
      }
      const blob = await res.blob();
      const file = new File([blob], fileName, {
        type: blob.type || "image/webp",
      });
      await runAudit([file], {
        captureSource: "SANDBOX_SAMPLE",
        sandboxSampleId: sampleId,
      });
    },
    [runAudit]
  );

  const isShieldArmed = Boolean(shieldSessionId) && hsmState !== "S0_IDLE";
  const showOnboarding = mounted && !onboardingCompleted && !sandboxMode && !wantsSandboxFromUrl;

  return (
    <div className="min-h-dvh bg-slate-50 pb-24">
      {/* Dải hổ phách mỏng CHỈ hiện khi bật Chế độ Dùng thử Giám khảo */}
      {sandboxMode && (
        <div className="border-b border-amber-300 bg-amber-100 px-4 py-2 text-amber-950">
          <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 text-sm font-semibold">
            <span className="flex items-center gap-1.5">
              <FlaskConical className="size-4 text-amber-800" aria-hidden="true" />
              Chế độ Dùng thử Giám khảo — Dữ liệu cô lập an toàn
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setSandboxDrawerOpen(true)}
              className="h-8 rounded-lg bg-amber-800 px-3 text-xs font-bold text-white hover:bg-amber-900"
            >
              Mở hướng dẫn 3 bước
            </Button>
          </div>
        </div>
      )}

      {/* Header tối giản: Thương hiệu + Trạng thái Khiên + Công tắc Dùng thử + Cài đặt */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
              <ShieldCheck className="size-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-extrabold leading-none text-slate-950">
                VayShield
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                {isShieldArmed ? "Khiên 24h đang bật" : "Trợ lý an toàn vay"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="sandbox-mode-switch"
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <span>Dùng thử</span>
              <Switch
                id="sandbox-mode-switch"
                size="sm"
                checked={sandboxMode}
                disabled={isTogglingSandbox}
                onCheckedChange={(checked) => void handleToggleSandbox(checked)}
              />
            </label>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Mở cài đặt và quyền riêng tư"
              onClick={() => setSettingsOpen(true)}
              className="size-10 rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-950"
            >
              <Settings className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-2xl space-y-4 px-4 py-5">
        {/* BIỂU NGỮ XANH TO NHẤT KHI NGƯỜI THÂN BẮN THẺ GIẢI CỨU 2 CHIỀU */}
        {incomingRescueCard && (
          <Alert className="border-2 border-emerald-600 bg-emerald-50 text-emerald-950 shadow-md">
            <ShieldCheck className="size-6 text-emerald-700" aria-hidden="true" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <AlertTitle className="text-lg font-extrabold">
                  Tin nhắn khẩn từ {incomingRescueCard.guardian_alias}!
                </AlertTitle>
                <AlertDescription className="mt-1 text-base font-bold text-emerald-900">
                  {incomingRescueCard.message_vi}
                </AlertDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Ẩn thẻ giải cứu"
                onClick={() => setIncomingRescueCard(null)}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </Alert>
        )}

        {/* Nội dung chính theo 2 tab trên trang chủ */}
        {activeTab === "audit" ? (
          <ContractAuditPanel
            auditState={auditState}
            dailyWageVnd={dailyWageVnd}
            voiceAutoPlay={voiceAutoPlay}
            isSpeaking={isSpeaking}
            blockedAutoplay={blockedAutoplay}
            onRunAudit={runAudit}
            onRetry={retryLast}
            onReset={reset}
            onRecalculate={recalculate}
            onOpenVoiceDrawer={() => setVoiceDrawerOpen(true)}
            onGoToShieldTab={() => setActiveTab("shield")}
            onSpeak={speak}
            onStopSpeak={stop}
          />
        ) : (
          <FamilyPairingPanel
            auth={auth}
            wsConnected={wsStatus === "connected"}
            onTriggerCalmLockPreview={() =>
              openInterception({
                sessionId: shieldSessionId ?? "preview-calm-session",
                audioCallState: "ACTIVE_VOIP",
                screenShareDetected: false,
                reasonHeadline:
                  "Phát hiện bạn mở chuyển tiền khi đang nghe điện thoại ngay sau khi nhận vay",
              })
            }
          />
        )}

        {/* Chân trang gọn gàng — minh bạch quyền riêng tư & lối vào phụ B2B */}
        <footer className="pt-4 text-center text-xs text-slate-500 space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge variant="outline" className="border-slate-300 text-slate-700 font-medium">
              Không lưu OTP
            </Badge>
            <Badge variant="outline" className="border-slate-300 text-slate-700 font-medium">
              Không giữ tiền
            </Badge>
            <Badge variant="outline" className="border-slate-300 text-slate-700 font-medium">
              Luật 91/2025
            </Badge>
          </div>
          <p className="text-slate-500">
            Dành cho Tổ chức Tài chính &amp; Giám khảo:{" "}
            <Link href="/workspace" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
              Fraud Ops (/workspace)
            </Link>{" "}
            ·{" "}
            <Link href="/developers" className="font-semibold text-slate-700 underline-offset-2 hover:underline">
              Tài liệu API (/developers)
            </Link>
          </p>
        </footer>
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelectHomeTab={(tab) => setActiveTab(tab)}
        shieldArmed={isShieldArmed}
      />

      {/* Các Drawer / Modal tăng dần — chỉ mở khi người dùng cần */}
      <OnboardingSheet open={showOnboarding} onCompleted={() => {}} />
      <PrivacySettingsDrawer open={settingsOpen} onOpenChange={setSettingsOpen} />
      <VoiceTermsDrawer
        open={voiceDrawerOpen}
        onOpenChange={setVoiceDrawerOpen}
        auth={auth}
        onResultReady={(res) => {
          setActiveTab("audit");
          setVoiceResult(res.audit_id, res.verdict);
        }}
      />
      <ShieldInterceptionModal auth={auth} onSpeak={speak} />
      <JudgeSandboxSheet onLoadSampleImage={handleLoadSampleImage} />
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-2xl space-y-4 p-6">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      }
    >
      <BorrowerHomeContent />
    </Suspense>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, SpinnerGap } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import { createSandboxSession, simulateSandboxEvent } from "@/lib/api-client";
import { captureVipCodeFromUrl } from "@/lib/vip-code";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

/** Cổng trình diễn cho giám khảo (/demo), tách khỏi thanh tiêu đề của người dân. */
export function DemoPortal() {
  const sandboxToken = useVayShieldStore((s) => s.sandboxToken);
  const activateSandbox = useVayShieldStore((s) => s.activateSandbox);
  const setHsmState = useVayShieldStore((s) => s.setHsmState);
  const openInterception = useVayShieldStore((s) => s.openInterception);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const sandboxTier = useVayShieldStore((s) => s.sandboxTier);

  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState({ s1: false, s2: false, s3: false });

  const { speak } = useVietnameseVoice({ sandboxToken });

  const ensureSandbox = async (): Promise<string> => {
    if (sandboxToken) return sandboxToken;
    // Link giám khảo /demo?vip=<mã> (hoặc /?vip=) → làn JUDGE_VIP; không có mã → PUBLIC
    const res = await createSandboxSession(captureVipCodeFromUrl());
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

  const steps = [
    {
      key: "s1",
      done: doneSteps.s1,
      title: "Soi hợp đồng mẫu",
      desc: "Trang chủ có sẵn 3 tình huống: app cắt phế 35%, mạo danh FE Credit và Vietcombank minh bạch. Bấm một mẫu để xem kết quả.",
      action: (
        <Link
          href="/"
          onClick={() => setDoneSteps((p) => ({ ...p, s1: true }))}
          className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
        >
          Mở trang chủ và bấm mẫu thử
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      ),
    },
    {
      key: "s2",
      done: doneSteps.s2,
      title: "Mô phỏng cuộc gọi lừa đảo",
      desc: "Chạy chuỗi: nhận giải ngân, cuộc gọi Zalo kèm chia sẻ màn hình, mở app ngân hàng. Màn hình Khóa bình tĩnh 15 giây sẽ hiện ra.",
      action: (
        <Button
          type="button"
          size="lg"
          disabled={busyStep === "station3"}
          onClick={() => void runStation3AttackSimulation()}
          className="w-full sm:w-auto"
        >
          {busyStep === "station3" ? (
            <>
              <SpinnerGap size={16} className="animate-spin" aria-hidden="true" />
              Đang kích hoạt...
            </>
          ) : (
            "Chạy kịch bản lừa đảo"
          )}
        </Button>
      ),
    },
    {
      key: "s3",
      done: false,
      title: "Người thân và ngân hàng",
      desc: "Thử nhập mã 6 số ở cổng người thân, hoặc mở bàn làm việc tối của ngân hàng.",
      action: (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href="/guardian"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
          >
            Cổng người thân
          </Link>
          <Link
            href="/workspace"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full sm:w-auto")}
          >
            Bàn làm việc ngân hàng
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-dvh bg-background px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-8">
        <Link href="/" className="inline-block text-sm text-primary hover:underline">
          ← Quay về ứng dụng
        </Link>

        <header className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Badge variant="caution">Sandbox — dữ liệu giả lập</Badge>
            {sandboxTier ? (
              <Badge variant={sandboxTier === "JUDGE_VIP" ? "safe" : "outline"}>
                Làn {sandboxTier}
              </Badge>
            ) : null}
          </div>
          <h1 className="type-display text-foreground">Kịch bản trình diễn 3 bước</h1>
          <p className="max-w-prose text-base text-muted-foreground">
            Mỗi bước chạy trên môi trường thử, tách biệt với dữ liệu thật của người dùng.
          </p>
        </header>

        <ol className="space-y-6">
          {steps.map((step, idx) => (
            <li key={step.key} className="flex gap-4">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium",
                  step.done
                    ? "border-safe-border bg-safe-soft text-safe"
                    : "border-border text-muted-foreground"
                )}
              >
                {step.done ? <CheckCircle size={16} weight="fill" aria-label="Đã xong" /> : idx + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="space-y-1">
                  <h2 className="type-heading text-foreground">{step.title}</h2>
                  <p className="max-w-prose text-sm text-muted-foreground">{step.desc}</p>
                </div>
                {step.action}
              </div>
            </li>
          ))}
        </ol>

        <Card className="p-4 sm:p-6">
          <h2 className="type-heading text-foreground">Tài liệu và công cụ khác</h2>
          <ul className="mt-2 divide-y text-sm">
            <li className="py-2">
              <Link href="/developers" className="text-primary hover:underline">
                Tài liệu API cho nhà phát triển →
              </Link>
            </li>
            <li className="py-2">
              <Link href="/shield" className="text-primary hover:underline">
                Khiên 24h →
              </Link>
            </li>
          </ul>
        </Card>
      </div>

      <ShieldInterceptionModal auth={{ sandboxToken }} onSpeak={speak} />
    </div>
  );
}

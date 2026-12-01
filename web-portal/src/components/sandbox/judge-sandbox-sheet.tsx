"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  Loader2,
  PhoneIncoming,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { simulateSandboxEvent } from "@/lib/api-client";
import { SANDBOX_CONTRACT_SAMPLES } from "@/lib/microcopy";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

interface JudgeSandboxSheetProps {
  onLoadSampleImage: (sampleUrl: string, sampleId: string, fileName: string) => Promise<void>;
}

/**
 * Ngăn kéo Sandbox Mode kiểu Stripe (3 bước đánh số 1 → 2 → 3 — File 5 v4.0 §2.4):
 * - Chạy xuyên qua chính giao diện & Backend thật trong namespace cô lập (X-Sandbox-Session).
 * - Không bao giờ hiển thị vỏ điện thoại giả lập; luôn nạp ảnh thật từ public/sandbox-samples/
 *   và bắn sự kiện thật qua POST /api/v1/sandbox/simulate-event.
 */
export function JudgeSandboxSheet({ onLoadSampleImage }: JudgeSandboxSheetProps) {
  const sandboxMode = useVayShieldStore((s) => s.sandboxMode);
  const sandboxToken = useVayShieldStore((s) => s.sandboxToken);
  const sandboxNamespace = useVayShieldStore((s) => s.sandboxNamespace);
  const sandboxTier = useVayShieldStore((s) => s.sandboxTier);
  const sandboxDrawerOpen = useVayShieldStore((s) => s.sandboxDrawerOpen);
  const sandboxStepDone = useVayShieldStore((s) => s.sandboxStepDone);

  const setSandboxDrawerOpen = useVayShieldStore((s) => s.setSandboxDrawerOpen);
  const markSandboxStep = useVayShieldStore((s) => s.markSandboxStep);
  const deactivateSandbox = useVayShieldStore((s) => s.deactivateSandbox);
  const setHsmState = useVayShieldStore((s) => s.setHsmState);
  const openInterception = useVayShieldStore((s) => s.openInterception);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!sandboxMode || !sandboxToken) return null;

  const handleSampleClick = async (sample: (typeof SANDBOX_CONTRACT_SAMPLES)[number]) => {
    setBusyKey(sample.id);
    try {
      setSandboxDrawerOpen(false);
      await onLoadSampleImage(sample.fileUrl, sample.id, `${sample.id}.webp`);
      markSandboxStep("step1");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa nạp được ảnh mẫu.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSimEvent = async (
    eventType:
      | "BANK_DISBURSEMENT_NOTIF"
      | "INCOMING_SCAM_CALL"
      | "BANK_APP_OPENED"
      | "RESET_SCENARIO",
    key: string
  ) => {
    setBusyKey(key);
    try {
      const res = await simulateSandboxEvent(sandboxToken, {
        event_type: eventType,
        params:
          eventType === "BANK_DISBURSEMENT_NOTIF"
            ? { amount_bucket_tier: "TIER_10M_30M", fiber_key: "default" }
            : eventType === "INCOMING_SCAM_CALL"
              ? { call_state: "ACTIVE_VOIP", screen_share: true, fiber_key: "default" }
              : { fiber_key: "default" },
      });
      setHsmState(res.resulting_hsm_state);

      if (eventType === "BANK_DISBURSEMENT_NOTIF") {
        toast.success("Đã ghi nhận thông báo giải ngân +20tr → Khiên 24h tự động bật!");
      } else if (eventType === "INCOMING_SCAM_CALL") {
        toast.warning("Đã bật trạng thái cuộc gọi Zalo + Chia sẻ màn hình!");
      } else if (eventType === "BANK_APP_OPENED") {
        markSandboxStep("step2");
        setSandboxDrawerOpen(false);
        openInterception({
          sessionId: shieldSessionId ?? res.event_id,
          audioCallState: "ACTIVE_VOIP",
          screenShareDetected: true,
          reasonHeadline:
            "Phát hiện mở App Ngân hàng khi đang nghe gọi Zalo & chia sẻ màn hình ngay sau lúc nhận giải ngân!",
        });
      } else if (eventType === "RESET_SCENARIO") {
        toast.info("Đã đặt lại sạch dữ liệu phiên Dùng thử.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa kích hoạt được sự kiện.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Sheet open={sandboxDrawerOpen} onOpenChange={setSandboxDrawerOpen}>
      <SheetContent side="right" className="w-full sm:max-w-md bg-white text-slate-950 overflow-y-auto">
        <SheetHeader className="text-left pb-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-amber-600 text-white hover:bg-amber-600">
              <FlaskConical className="mr-1 size-3.5" aria-hidden="true" />
              Chế độ Dùng thử Giám khảo
            </Badge>
            {sandboxTier === "JUDGE_VIP" && (
              <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">
                <Sparkles className="mr-1 size-3" aria-hidden="true" />
                VIP
              </Badge>
            )}
          </div>
          <SheetTitle className="text-xl font-bold text-slate-950">
            Trải nghiệm trọn luồng thật trong 90 giây
          </SheetTitle>
          <SheetDescription className="text-sm text-slate-700">
            Mọi thao tác đi xuyên qua Backend &amp; AI thật trong không gian cô lập{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">
              {sandboxNamespace}
            </code>
            .
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-6 space-y-5">
          {/* BƯỚC 1 */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-slate-950">
                Bước 1 — Soi hợp đồng mẫu (Trạm 2)
              </p>
              {sandboxStepDone.step1 && (
                <CheckCircle2 className="size-4 text-emerald-700" aria-label="Đã thử bước 1" />
              )}
            </div>
            <p className="text-xs text-slate-600">
              1 chạm nạp ảnh mẫu từ bộ benchmark vào đúng khung tải ảnh thật trên trang chủ:
            </p>
            <div className="space-y-2">
              {SANDBOX_CONTRACT_SAMPLES.map((sample) => (
                <Button
                  key={sample.id}
                  type="button"
                  variant="outline"
                  disabled={busyKey !== null}
                  onClick={() => void handleSampleClick(sample)}
                  className="h-auto w-full justify-start whitespace-normal py-2.5 px-3 text-left"
                >
                  {busyKey === sample.id ? (
                    <Loader2 className="mr-2 size-4 shrink-0 animate-spin" aria-hidden="true" />
                  ) : null}
                  <div className="space-y-0.5">
                    <p className="text-sm font-bold text-slate-950">{sample.title}</p>
                    <p className="text-xs font-normal text-slate-600">{sample.subtitle}</p>
                  </div>
                </Button>
              ))}
            </div>
          </div>

          {/* BƯỚC 2 */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-slate-950">
                Bước 2 — Kích hoạt Khiên 24h &amp; Khóa 15s (Trạm 3)
              </p>
              {sandboxStepDone.step2 && (
                <CheckCircle2 className="size-4 text-emerald-700" aria-label="Đã thử bước 2" />
              )}
            </div>
            <p className="text-xs text-slate-600">
              Bấm lần lượt 3 nút dưới để bắn sự kiện thật qua lõi bảo vệ:
            </p>
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                disabled={busyKey !== null}
                onClick={() => void handleSimEvent("BANK_DISBURSEMENT_NOTIF", "disb")}
                className="h-11 w-full justify-start text-sm font-semibold"
              >
                <Smartphone className="mr-2 size-4 text-emerald-700" aria-hidden="true" />
                2A. Giả lập thông báo giải ngân +20tr
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busyKey !== null}
                onClick={() => void handleSimEvent("INCOMING_SCAM_CALL", "call")}
                className="h-11 w-full justify-start text-sm font-semibold"
              >
                <PhoneIncoming className="mr-2 size-4 text-amber-700" aria-hidden="true" />
                2B. Giả lập cuộc gọi Zalo + Chia sẻ màn hình
              </Button>
              <Button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleSimEvent("BANK_APP_OPENED", "bank")}
                className="h-11 w-full justify-start bg-red-700 text-sm font-bold text-white hover:bg-red-800"
              >
                <ShieldAlert className="mr-2 size-4" aria-hidden="true" />
                2C. Mở App Ngân hàng → Bật Khóa 15 giây!
              </Button>
            </div>
          </div>

          {/* BƯỚC 3 */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-3.5">
            <p className="text-sm font-bold text-slate-950">
              Bước 3 — Kiểm thử Gia đình, B2B &amp; Xem Song Song
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/guardian"
                target="_blank"
                onClick={() => markSandboxStep("step3")}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 hover:bg-slate-100"
              >
                Trang /guardian
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/workspace"
                target="_blank"
                onClick={() => markSandboxStep("step3")}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 text-sm font-bold text-white hover:bg-slate-800"
              >
                B2B /workspace
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/developers"
                target="_blank"
                onClick={() => markSandboxStep("step3")}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 hover:bg-slate-100"
              >
                API /developers
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
              <Link
                href="/triage"
                onClick={() => {
                  markSandboxStep("step3");
                  setSandboxDrawerOpen(false);
                }}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 text-sm font-bold text-red-900 hover:bg-red-100"
              >
                Cấp cứu /triage
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
            <Link
              href="/sandbox-split"
              onClick={() => {
                markSandboxStep("step3");
                setSandboxDrawerOpen(false);
              }}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-bold text-white hover:bg-amber-700"
            >
              Mở chế độ xem song song 3 màn hình (/sandbox-split)
            </Link>
          </div>

          <Separator />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busyKey !== null}
              onClick={() => void handleSimEvent("RESET_SCENARIO", "reset")}
              className="h-11 flex-1 text-sm font-semibold"
            >
              <RotateCcw className="mr-1.5 size-4" aria-hidden="true" />
              Đặt lại kịch bản
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                deactivateSandbox();
                toast.info("Đã quay về chế độ Sản phẩm Thật.");
              }}
              className="h-11 text-sm font-semibold text-slate-700"
            >
              Tắt Dùng thử
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

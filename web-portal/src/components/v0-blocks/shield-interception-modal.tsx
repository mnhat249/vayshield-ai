"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  CheckCircle2,
  Loader2,
  OctagonAlert,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Volume2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  ApiClientError,
  escalateShieldEmergency,
  evaluateShieldResponse,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import {
  buildShuffledShieldChoices,
  ONTOLOGY_AXIS_PLAIN_VI,
  type ShieldChoiceItem,
} from "@/lib/microcopy";
import type { EvaluateResponseResult } from "@/lib/sse-types";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const COOLDOWN_MS = 15_000;

interface ShieldInterceptionModalProps {
  auth: BorrowerAuthOptions;
  onSpeak: (textVi: string, options?: { force?: boolean }) => Promise<void>;
}

/**
 * Hộp thoại Khóa Bình Tĩnh 15 giây & Giải cứu 2 chiều (Trạm 3 Web — File 5 v4.0 Prompt 2):
 * - Chặn tắt bằng phím Escape / bấm ngoài khi remainingMs > 0 (EC-UX02)
 * - Đếm ngược bằng đồng hồ đơn điệu performance.now() chống tắt animation (EC-UX03)
 * - Hiển thị biểu ngữ XANH lớn nhất trên cùng khi nhận Thẻ Giải cứu từ người thân
 * - Trộn động 3 nút hỏi nhẹ nhàng gọi POST /api/v1/shield/evaluate-response
 */
export function ShieldInterceptionModal({
  auth,
  onSpeak,
}: ShieldInterceptionModalProps) {
  const interception = useVayShieldStore((s) => s.interception);
  const incomingRescueCard = useVayShieldStore((s) => s.incomingRescueCard);
  const sandboxMode = useVayShieldStore((s) => s.sandboxMode);
  const closeInterception = useVayShieldStore((s) => s.closeInterception);
  const setHsmState = useVayShieldStore((s) => s.setHsmState);

  const [remainingMs, setRemainingMs] = useState(COOLDOWN_MS);
  const [selectedChoice, setSelectedChoice] = useState<ShieldChoiceItem["choice_id"] | null>(null);
  const [personalNote, setPersonalNote] = useState("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isEscalating, setIsEscalating] = useState(false);
  const [evalResult, setEvalResult] = useState<EvaluateResponseResult | null>(null);
  const [escalatedInfo, setEscalatedInfo] = useState<string | null>(null);

  const openedAtRef = useRef<number>(0);

  const activeSessionId = interception.sessionId ?? "local-calm-session";
  const choices = useMemo(
    () => buildShuffledShieldChoices(activeSessionId),
    [activeSessionId]
  );

  // Đồng hồ đếm ngược đơn điệu 15 giây (EC-UX03)
  useEffect(() => {
    if (!interception.open) {
      setRemainingMs(COOLDOWN_MS);
      setSelectedChoice(null);
      setPersonalNote("");
      setEvalResult(null);
      setEscalatedInfo(null);
      return;
    }

    openedAtRef.current = performance.now();
    setRemainingMs(COOLDOWN_MS);

    void onSpeak(
      "Khoan đã! Bạn vừa nhận tiền giải ngân và đang có cuộc gọi. Hãy bình tĩnh chờ 15 giây và tắt chia sẻ màn hình nếu ai đó đang xem máy của bạn."
    );

    const timer = window.setInterval(() => {
      const elapsed = performance.now() - openedAtRef.current;
      const left = Math.max(0, COOLDOWN_MS - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        window.clearInterval(timer);
      }
    }, 100);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interception.open]);

  // Chặn phím Escape khi đang khóa 15 giây (EC-UX02)
  useEffect(() => {
    if (!interception.open || remainingMs <= 0) return;
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", blockEscape, true);
    return () => window.removeEventListener("keydown", blockEscape, true);
  }, [interception.open, remainingMs]);

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const progressPercent = Math.round(((COOLDOWN_MS - remainingMs) / COOLDOWN_MS) * 100);
  const isLocked = remainingMs > 0;

  const submitChoice = async (
    choiceId: ShieldChoiceItem["choice_id"],
    utteranceText?: string
  ) => {
    setSelectedChoice(choiceId);
    setIsEvaluating(true);
    const hesitationMs = Math.max(0, Math.round(performance.now() - openedAtRef.current));

    try {
      const res = await evaluateShieldResponse(
        {
          session_id: activeSessionId,
          challenge_id: `ch_${activeSessionId.slice(0, 12)}`,
          choice_id: choiceId,
          utterance_text: utteranceText?.trim() || null,
          sensors: {
            audio_call_state: interception.audioCallState,
            screen_share_detected: interception.screenShareDetected,
            hesitation_ms: hesitationMs,
            bank_app_reopen_count: 1,
          },
        },
        auth
      );
      setEvalResult(res);
      setHsmState(res.next_hsm_state);
      if (res.tts_script_vi) {
        void onSpeak(res.tts_script_vi, { force: true });
      }
    } catch (err) {
      // Nếu chưa có session_id trên server (ví dụ bấm xem thử khi chưa arm) vẫn nhắc an toàn
      const fallbackMsg =
        choiceId === "ch_reversal" || choiceId === "ch_verify"
          ? "CẢNH BÁO ĐỎ: Đây là kịch bản lừa đảo cực kỳ phổ biến! Ngân hàng KHÔNG BAO GIỜ yêu cầu bạn chuyển tiền để hủy vay hay mở khóa hồ sơ."
          : err instanceof Error
            ? err.message
            : "Hãy kiểm tra kỹ người nhận tiền trước khi bấm chuyển khoản.";
      toast.warning(fallbackMsg);
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleEscalateFamily = async () => {
    setIsEscalating(true);
    try {
      const eventId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `esc-${crypto.randomUUID()}`
          : `esc-${Date.now()}`;
      const res = await escalateShieldEmergency(
        {
          session_id: activeSessionId,
          reason: "COERCION_DETECTED",
          hsm_state: evalResult?.next_hsm_state ?? "S7_ESCALATED_SCAM_CONFIRMED",
          detected_axes: evalResult?.detected_axes?.map((a) => a.axis) ?? ["C7"],
          client_event_id: eventId,
          occurred_at: new Date().toISOString(),
        },
        auth
      );
      if (res.guardians_targeted > 0) {
        setEscalatedInfo(
          `Đã gửi báo động khẩn cấp tới ${res.guardians_targeted} người thân (không tiết lộ số tiền vay).`
        );
        toast.success("Đã gửi báo động khẩn tới người thân!");
      } else {
        setEscalatedInfo(
          "Chưa có người thân nào liên kết. Bạn hãy tắt cuộc gọi lạ và gọi ngay cho người nhà kiểm chứng!"
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 403 && sandboxMode) {
        setEscalatedInfo(
          "Phiên Dùng thử (Sandbox) chặn gửi tin nhắn thật để tránh làm phiền số điện thoại thật. Hãy tắt Sandbox và ghép đôi 2 tab trình duyệt để kiểm thử báo động 2 chiều thật!"
        );
      } else {
        toast.error(
          err instanceof Error ? err.message : "Chưa gửi được báo động, hãy gọi trực tiếp cho người thân."
        );
      }
    } finally {
      setIsEscalating(false);
    }
  };

  return (
    <AlertDialog
      open={interception.open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isLocked) {
          closeInterception();
        }
      }}
    >
      <AlertDialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto bg-white p-5 text-slate-950 sm:max-w-lg">
        {/* BIỂU NGỮ XANH GIẢI CỨU TỪ NGƯỜI THÂN (HIỆN TO NHẤT TRÊN CÙNG) */}
        {incomingRescueCard && (
          <Alert className="border-2 border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm">
            <ShieldCheck className="size-6 text-emerald-700" aria-hidden="true" />
            <AlertTitle className="text-lg font-extrabold text-emerald-950">
              Tin nhắn khẩn từ {incomingRescueCard.guardian_alias}!
            </AlertTitle>
            <AlertDescription className="mt-1 text-base font-bold text-emerald-900">
              {incomingRescueCard.message_vi}
            </AlertDescription>
          </Alert>
        )}

        <AlertDialogHeader className="text-left space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge className="bg-red-700 text-white hover:bg-red-700 px-3 py-1 text-sm font-bold">
              <OctagonAlert className="mr-1.5 size-4" aria-hidden="true" />
              KHÓA BÌNH TĨNH 15 GIÂY
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void onSpeak(
                  evalResult?.tts_script_vi ||
                    "Khoan đã! Tuyệt đối không chuyển tiền khi đang nghe điện thoại từ người lạ. Hãy bình tĩnh chờ hết 15 giây.",
                  { force: true }
                )
              }
              className="h-9 rounded-lg text-sm font-bold"
            >
              <Volume2 className="mr-1.5 size-4 text-red-700" aria-hidden="true" />
              Nghe lại cảnh báo
            </Button>
          </div>

          <AlertDialogTitle className="text-2xl font-extrabold text-red-900 leading-snug">
            {interception.reasonHeadline}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-base text-slate-800">
            Kẻ gian thường tạo áp lực gấp gáp để bạn chuyển tiền ngay. Hãy hít thở sâu — 15 giây này giúp bảo vệ tiền của bạn.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Thanh đếm ngược tuyến tính theo đồng hồ đơn điệu */}
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-2">
          <div className="flex items-center justify-between text-base font-bold text-red-950">
            <span>{isLocked ? "Thời gian bình tĩnh còn lại" : "Đã hết 15 giây bình tĩnh"}</span>
            <span className="font-mono text-2xl font-extrabold tabular-nums">
              {isLocked ? `${remainingSeconds}s` : "0s"}
            </span>
          </div>
          <Progress
            value={progressPercent}
            aria-label="Thanh đếm ngược 15 giây bình tĩnh"
            className="h-3"
          />
          {interception.screenShareDetected && (
            <p className="text-sm font-bold text-red-800">
              Cảnh báo: Phát hiện có ứng dụng đang xem màn hình của bạn — hãy TẮT chia sẻ màn hình ngay!
            </p>
          )}
        </div>

        {/* 3 NÚT HỎI BẤT ĐỐI XỨNG (chọn nhẹ nhàng, không buộc tội) */}
        <div className="space-y-3">
          <p className="text-base font-bold text-slate-950">
            Giao dịch chuyển tiền lúc này dùng để làm gì?
          </p>

          <div className="space-y-2.5">
            {choices.map((item) => {
              const isSelected = selectedChoice === item.choice_id;
              return (
                <button
                  key={item.choice_id}
                  type="button"
                  disabled={isEvaluating}
                  onClick={() => {
                    if (item.choice_id === "ch_personal") {
                      setSelectedChoice("ch_personal");
                    } else {
                      void submitChoice(item.choice_id);
                    }
                  }}
                  className={`min-h-14 w-full rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-slate-950 ${
                    isSelected
                      ? "border-slate-950 bg-slate-100"
                      : "border-slate-300 bg-white hover:border-slate-500 hover:bg-slate-50"
                  }`}
                >
                  <p className="text-base font-bold text-slate-950">{item.label_vi}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{item.hint_vi}</p>
                </button>
              );
            })}
          </div>

          {selectedChoice === "ch_personal" && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <Label htmlFor="calm-personal-note" className="text-sm font-bold text-slate-900">
                Nhập ngắn gọn mục đích (ví dụ: &ldquo;đóng tiền trọ&rdquo;, &ldquo;gửi tiền cho mẹ&rdquo;)
              </Label>
              <Input
                id="calm-personal-note"
                value={personalNote}
                onChange={(e) => setPersonalNote(e.target.value)}
                placeholder="Ví dụ: mua đồ siêu thị"
                className="h-12 bg-white text-base"
              />
              <Button
                type="button"
                disabled={isEvaluating}
                onClick={() => void submitChoice("ch_personal", personalNote)}
                className="h-12 w-full rounded-xl bg-slate-950 text-base font-bold text-white"
              >
                {isEvaluating ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                    Đang kiểm tra an toàn...
                  </>
                ) : (
                  "Xác nhận giao dịch cá nhân"
                )}
              </Button>
            </div>
          )}
        </div>

        {/* KẾT QUẢ PHÂN TÍCH 10 TRỤC TỪ BACKEND */}
        {evalResult && (
          <Alert
            className={
              evalResult.action === "PASS"
                ? "border-emerald-400 bg-emerald-50 text-emerald-950"
                : "border-red-400 bg-red-50 text-red-950"
            }
          >
            {evalResult.action === "PASS" ? (
              <CheckCircle2 className="size-5 text-emerald-700" aria-hidden="true" />
            ) : (
              <ShieldAlert className="size-5 text-red-700" aria-hidden="true" />
            )}
            <AlertTitle className="text-base font-extrabold">
              {evalResult.action === "PASS"
                ? "Chưa thấy dấu hiệu bị ép chuyển tiền"
                : "DỪNG LẠI! Phát hiện dấu hiệu kịch bản lừa đảo"}
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-2 text-sm">
              <p className="font-medium text-slate-900">{evalResult.message_vi}</p>
              {(evalResult.detected_axes?.length ?? 0) > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-red-900 font-semibold">
                  {(evalResult.detected_axes ?? []).map((d) => (
                    <li key={d.axis}>{ONTOLOGY_AXIS_PLAIN_VI[d.axis] ?? d.name}</li>
                  ))}
                </ul>
              )}
              {evalResult.callback_hotline_hint_vi && (
                <p className="rounded-lg bg-white/80 p-2 text-xs font-semibold text-slate-900">
                  <PhoneCall className="mr-1 inline size-3.5" aria-hidden="true" />
                  {evalResult.callback_hotline_hint_vi}
                </p>
              )}
            </AlertDescription>
          </Alert>
        )}

        {escalatedInfo && (
          <Alert className="border-emerald-300 bg-emerald-50 text-emerald-950">
            <CheckCircle2 className="size-5 text-emerald-700" aria-hidden="true" />
            <AlertDescription className="text-sm font-semibold">{escalatedInfo}</AlertDescription>
          </Alert>
        )}

        <Separator />

        {/* HÀNH ĐỘNG KHẨN & THOÁT AN TOÀN */}
        <div className="space-y-2.5">
          <Button
            type="button"
            disabled={isEscalating}
            onClick={() => void handleEscalateFamily()}
            className="h-14 w-full rounded-xl bg-red-700 text-base font-bold text-white hover:bg-red-800"
          >
            {isEscalating ? (
              <>
                <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                Đang gửi báo động khẩn...
              </>
            ) : (
              <>
                <Siren className="mr-2 size-5" aria-hidden="true" />
                Báo khẩn cấp cho Người thân ngay
              </>
            )}
          </Button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Link
              href="/triage"
              onClick={() => closeInterception()}
              className="inline-flex h-12 items-center justify-center rounded-xl border border-red-300 bg-red-50 px-3 text-sm font-bold text-red-900 hover:bg-red-100"
            >
              Đã lỡ chuyển tiền → Cấp cứu
            </Link>
            <Button
              type="button"
              variant="outline"
              disabled={isLocked}
              aria-describedby="calm-close-reason"
              onClick={() => closeInterception()}
              className="h-12 rounded-xl text-sm font-bold"
            >
              {isLocked
                ? `Chờ ${remainingSeconds}s mới đóng được`
                : "Tôi đã dừng — Đóng cửa sổ"}
            </Button>
          </div>
          {isLocked && (
            <p id="calm-close-reason" className="text-center text-xs text-slate-600">
              Cửa sổ tự mở nút đóng sau {remainingSeconds} giây để giúp bạn không bấm vội theo lời giục qua điện thoại.
            </p>
          )}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

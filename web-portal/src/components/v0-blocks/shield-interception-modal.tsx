"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  CheckCircle,
  PhoneCall,
  ShieldCheck,
  ShieldWarning,
  SpeakerHigh,
  SpinnerGap,
  WarningOctagon,
} from "@phosphor-icons/react";
import { EscalationTimeline } from "@/components/craft/escalation-timeline";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import { useEscalationStore } from "@/stores/useEscalationStore";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const COOLDOWN_MS = 15_000;

interface ShieldInterceptionModalProps {
  auth: BorrowerAuthOptions;
  onSpeak: (textVi: string, options?: { force?: boolean }) => Promise<void>;
}

/**
 * Hộp thoại khóa 15 giây khi có cuộc gọi lạ lúc mở chuyển tiền:
 * - Chặn tắt bằng phím Escape / bấm ngoài khi remainingMs > 0 (EC-UX02)
 * - Đếm ngược bằng đồng hồ đơn điệu performance.now() (EC-UX03)
 * - Hiện thẻ giải cứu của người thân ở trên cùng khi có
 * - Trộn thứ tự 3 lựa chọn rồi gọi POST /api/v1/shield/evaluate-response
 */
export function ShieldInterceptionModal({
  auth,
  onSpeak,
}: ShieldInterceptionModalProps) {
  const interception = useVayShieldStore((s) => s.interception);
  const incomingRescueCard = useVayShieldStore((s) => s.incomingRescueCard);
  const closeInterception = useVayShieldStore((s) => s.closeInterception);
  const setHsmState = useVayShieldStore((s) => s.setHsmState);

  const [remainingMs, setRemainingMs] = useState(COOLDOWN_MS);
  const [selectedChoice, setSelectedChoice] = useState<ShieldChoiceItem["choice_id"] | null>(null);
  const [personalNote, setPersonalNote] = useState("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isEscalating, setIsEscalating] = useState(false);
  const [evalResult, setEvalResult] = useState<EvaluateResponseResult | null>(null);
  const [escalatedInfo, setEscalatedInfo] = useState<string | null>(null);
  const [escalationId, setEscalationId] = useState<string | null>(null);
  const startEscalation = useEscalationStore((s) => s.startEscalation);
  const escalationRecord = useEscalationStore((s) =>
    escalationId ? s.records[escalationId] : undefined
  );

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
          ? "Cảnh báo: đây là kịch bản lừa đảo rất phổ biến. Ngân hàng không bao giờ yêu cầu bạn chuyển tiền để hủy vay hay mở khóa hồ sơ."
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
      const occurredAt = new Date().toISOString();
      const res = await escalateShieldEmergency(
        {
          session_id: activeSessionId,
          reason: "COERCION_DETECTED",
          hsm_state: evalResult?.next_hsm_state ?? "S7_ESCALATED_SCAM_CONFIRMED",
          detected_axes: evalResult?.detected_axes?.map((a) => a.axis) ?? ["C7"],
          client_event_id: eventId,
          occurred_at: occurredAt,
        },
        auth
      );
      if (res.guardians_targeted > 0) {
        startEscalation(res.escalation_id, occurredAt);
        setEscalationId(res.escalation_id);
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
      if (
        err instanceof ApiClientError &&
        (err.status === 401 || err.status === 403) &&
        Boolean(auth.sandboxToken)
      ) {
        setEscalatedInfo(
          "Phiên Dùng thử (Sandbox) chặn gửi tin nhắn thật để tránh làm phiền số điện thoại thật. Muốn thử báo động 2 chiều thật: mở trang Khiên (/shield) ở một tab để lấy mã ghép đôi, rồi nhập mã đó ở trang Người thân (/guardian) trong tab khác."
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
      <AlertDialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-lg space-y-1 overflow-y-auto p-5 sm:max-w-lg">
        {incomingRescueCard && (
          <Alert variant="safe" className="border-l-4 border-l-safe p-3">
            <ShieldCheck size={20} weight="fill" aria-hidden="true" />
            <AlertTitle className="type-heading">
              Tin nhắn khẩn từ {incomingRescueCard.guardian_alias}
            </AlertTitle>
            <AlertDescription className="text-base text-foreground">
              {incomingRescueCard.message_vi}
            </AlertDescription>
          </Alert>
        )}

        <AlertDialogHeader className="space-y-2 text-left">
          <p className="flex items-center gap-2 text-sm font-medium text-danger">
            <WarningOctagon size={24} weight="fill" aria-hidden="true" />
            Khóa bình tĩnh 15 giây
          </p>
          <AlertDialogTitle className="type-title text-foreground">
            {interception.reasonHeadline}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-base text-muted-foreground">
            Kẻ gian thường tạo áp lực gấp gáp để bạn chuyển tiền ngay. Hãy hít thở sâu: 15 giây này
            giúp bảo vệ tiền của bạn.
          </AlertDialogDescription>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() =>
              void onSpeak(
                evalResult?.tts_script_vi ||
                  "Khoan đã! Tuyệt đối không chuyển tiền khi đang nghe điện thoại từ người lạ. Hãy bình tĩnh chờ hết 15 giây.",
                { force: true }
              )
            }
          >
            <SpeakerHigh size={16} aria-hidden="true" />
            Nghe lại cảnh báo
          </Button>
        </AlertDialogHeader>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-base text-foreground">
              {isLocked ? "Thời gian bình tĩnh còn lại" : "Đã hết 15 giây bình tĩnh"}
            </span>
            <span className="type-figure text-foreground">
              {isLocked ? `${remainingSeconds}s` : "0s"}
            </span>
          </div>
          <Progress
            value={progressPercent}
            aria-label="Thanh đếm ngược 15 giây bình tĩnh"
            className="h-2"
          />
          {interception.screenShareDetected && (
            <p className="text-sm font-medium text-danger">
              Có ứng dụng đang xem màn hình của bạn. Hãy tắt chia sẻ màn hình ngay.
            </p>
          )}
        </div>

        <div className="space-y-3">
          <p className="type-heading text-foreground">
            Khoản chuyển tiền lúc này dùng để làm gì?
          </p>

          <div className="space-y-2">
            {choices.map((item) => {
              const isSelected = selectedChoice === item.choice_id;
              return (
                <Button
                  key={item.choice_id}
                  type="button"
                  variant="outline"
                  disabled={isEvaluating}
                  onClick={() => {
                    if (item.choice_id === "ch_personal") {
                      setSelectedChoice("ch_personal");
                    } else {
                      void submitChoice(item.choice_id);
                    }
                  }}
                  className={cn(
                    "h-auto min-h-12 w-full flex-col items-start gap-0.5 whitespace-normal px-4 py-2.5 text-left",
                    isSelected && "border-primary bg-accent text-accent-foreground"
                  )}
                >
                  <span className="text-base font-medium">{item.label_vi}</span>
                  <span className="text-sm font-normal text-muted-foreground">{item.hint_vi}</span>
                </Button>
              );
            })}
          </div>

          {selectedChoice === "ch_personal" && (
            <div className="space-y-2">
              <Label htmlFor="calm-personal-note">
                Ghi ngắn gọn mục đích, ví dụ &ldquo;đóng tiền trọ&rdquo;, &ldquo;gửi tiền cho mẹ&rdquo;
              </Label>
              <Input
                id="calm-personal-note"
                value={personalNote}
                onChange={(e) => setPersonalNote(e.target.value)}
                placeholder="Ví dụ: mua đồ siêu thị"
                className="h-11 text-base"
              />
              <Button
                type="button"
                size="lg"
                disabled={isEvaluating}
                onClick={() => void submitChoice("ch_personal", personalNote)}
                className="w-full"
              >
                {isEvaluating ? (
                  <>
                    <SpinnerGap size={20} className="animate-spin" aria-hidden="true" />
                    Đang kiểm tra...
                  </>
                ) : (
                  "Xác nhận giao dịch cá nhân"
                )}
              </Button>
            </div>
          )}
        </div>

        {evalResult && (
          <Alert variant={evalResult.action === "PASS" ? "safe" : "danger"}>
            {evalResult.action === "PASS" ? (
              <CheckCircle size={20} weight="fill" aria-hidden="true" />
            ) : (
              <ShieldWarning size={20} weight="fill" aria-hidden="true" />
            )}
            <AlertTitle className="type-heading">
              {evalResult.action === "PASS"
                ? "Chưa thấy dấu hiệu bị ép chuyển tiền"
                : "Dừng lại: có dấu hiệu kịch bản lừa đảo"}
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-2 text-sm">
              <p className="text-foreground">{evalResult.message_vi}</p>
              {(evalResult.detected_axes?.length ?? 0) > 0 && (
                <ul className="list-disc space-y-1 pl-4 text-foreground">
                  {(evalResult.detected_axes ?? []).map((d) => (
                    <li key={d.axis}>{ONTOLOGY_AXIS_PLAIN_VI[d.axis] ?? d.name}</li>
                  ))}
                </ul>
              )}
              {evalResult.callback_hotline_hint_vi && (
                <p className="text-foreground">
                  <PhoneCall size={14} className="mr-1 inline" aria-hidden="true" />
                  {evalResult.callback_hotline_hint_vi}
                </p>
              )}
            </AlertDescription>
          </Alert>
        )}

        {escalatedInfo && (
          <Alert variant="safe">
            <CheckCircle size={20} weight="fill" aria-hidden="true" />
            <AlertDescription className="text-sm text-foreground">{escalatedInfo}</AlertDescription>
          </Alert>
        )}

        {escalationRecord && <EscalationTimeline record={escalationRecord} />}

        <Separator />

        <div className="space-y-2">
          <Button
            type="button"
            variant="destructive"
            size="lg"
            disabled={isEscalating}
            onClick={() => void handleEscalateFamily()}
            className="w-full"
          >
            {isEscalating ? (
              <>
                <SpinnerGap size={20} className="animate-spin" aria-hidden="true" />
                Đang gửi báo động...
              </>
            ) : (
              "Báo khẩn cấp cho người thân"
            )}
          </Button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Link
              href="/triage"
              onClick={() => closeInterception()}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Đã lỡ chuyển tiền
            </Link>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isLocked}
              aria-describedby="calm-close-reason"
              onClick={() => closeInterception()}
            >
              {isLocked ? `Chờ ${remainingSeconds}s mới đóng được` : "Tôi đã dừng, đóng lại"}
            </Button>
          </div>
          {isLocked && (
            <p id="calm-close-reason" className="text-center text-sm text-muted-foreground">
              Nút đóng sẽ mở sau {remainingSeconds} giây để bạn không bấm vội theo lời giục qua điện
              thoại.
            </p>
          )}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

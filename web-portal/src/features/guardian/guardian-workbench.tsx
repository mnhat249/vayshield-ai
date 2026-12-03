"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BellRinging,
  CheckCircle,
  MoonStars,
  PhoneCall,
  SignOut,
  SpinnerGap,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { OtpCodeBoxes } from "@/components/craft/otp-code-boxes";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import {
  confirmFamilyPairing,
  sendGuardianRescueCard,
} from "@/lib/api-client";
import {
  digestFromStaleAlert,
  formatClock,
  formatLatency,
  isStaleAlert,
  mergeAlertDigest,
  type EscalationRecord,
} from "@/lib/escalation-timeline";
import { ONTOLOGY_AXIS_PLAIN_VI } from "@/lib/microcopy";
import { cleanPairingCode, isValidPairingCode } from "@/lib/pairing-code";
import {
  getBrowserPushEnv,
  getPermissionState,
  getPushSupport,
  hasValidSubscription,
  registerServiceWorker,
  subscribeForPush,
  unsubscribePush,
  watchNotificationPermission,
  type PushEnv,
} from "@/lib/push";
import type { WebPushSubscription } from "@/lib/push";
import type {
  AlertDigestPayload,
  EmergencyAlertPayload,
  RescueCardType,
} from "@/lib/sse-types";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { EscalationTimeline } from "@/components/craft/escalation-timeline";

type PushUiState =
  | "checking"
  | "ready"
  | "granted"
  | "denied"
  | "unsupported"
  | "subscribe-failed"
  | "ios-needs-install"
  | "no-vapid-key";

const PUSH_FLAG_PREFIX = "vayshield.guardian.push-sent.";

// Cờ "subscription đã gửi qua pair-confirm" — lưu riêng theo linkId (store nằm ngoài vùng task).
// Giữ thêm bản trong bộ nhớ để localStorage lỗi vẫn đúng trong phiên.
const pushSentMemory = new Map<string, boolean>();

function readPushSentFlag(linkId: string): boolean {
  const mem = pushSentMemory.get(linkId);
  if (mem !== undefined) return mem;
  try {
    return window.localStorage.getItem(PUSH_FLAG_PREFIX + linkId) === "1";
  } catch {
    return false;
  }
}

export function __resetPushSentMemoryForTests(): void {
  pushSentMemory.clear();
}

function writePushSentFlag(linkId: string, sent: boolean): void {
  pushSentMemory.set(linkId, sent);
  try {
    if (sent) window.localStorage.setItem(PUSH_FLAG_PREFIX + linkId, "1");
    else window.localStorage.removeItem(PUSH_FLAG_PREFIX + linkId);
  } catch {
    // bỏ qua: bản trong bộ nhớ vẫn đúng trong phiên
  }
}

function isEndpointNotAllowed(err: unknown): boolean {
  const e = err as { status?: number; details?: Array<{ field?: string }> } | null;
  return (
    e?.status === 422 &&
    Array.isArray(e.details) &&
    e.details.some((d) => d.field === "body.webpush_subscription.endpoint")
  );
}

function derivePushState(env: PushEnv | null): PushUiState {
  if (!env) return "checking";
  const support = getPushSupport(env);
  if (support !== "supported") return support;
  const perm = getPermissionState(env);
  if (perm === "denied") return "denied";
  return perm === "default" ? "ready" : "granted";
}

function PairedPushNotice({ state, sent }: { state: PushUiState; sent: boolean }) {
  if (state === "denied") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Thông báo đang bị chặn. Để nhận cảnh báo khi đóng tab, hãy mở lại quyền thông báo trong
          cài đặt của trình duyệt cho trang này, rồi nhờ người thân tạo mã mới để ghép đôi lại.
        </AlertDescription>
      </Alert>
    );
  }
  if (sent && state === "granted") {
    return (
      <Alert variant="safe">
        <CheckCircle size={16} weight="fill" aria-hidden="true" />
        <AlertDescription>
          Đã bật thông báo khẩn cho kết nối này. Bạn vẫn nhận được cảnh báo khi đóng tab.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "subscribe-failed") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Chưa đăng ký được thông báo trên trình duyệt này. Bạn có thể thử ghép đôi lại sau; hiện
          hãy giữ tab mở hoặc dùng số điện thoại dự phòng.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "unsupported") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Trình duyệt này không nhận thông báo khi đóng tab. Giữ tab mở hoặc dùng số điện thoại dự
          phòng.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "ios-needs-install") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Để nhận thông báo khi đóng tab, hãy cài VayShield từ Chia sẻ &rarr; Thêm vào MH chính, mở
          từ Màn hình chính rồi ghép đôi lại.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "no-vapid-key") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Hệ thống chưa bật thông báo đẩy. Hãy giữ tab mở để nhận cảnh báo.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="caution">
      <AlertDescription>
        Thông báo khi đóng tab chưa bật cho kết nối này. Để bật: nhờ người thân tạo mã mới rồi ghép
        đôi lại trên trình duyệt này (cho phép thông báo khi được hỏi).
      </AlertDescription>
    </Alert>
  );
}

function PairingPushNotice({ state }: { state: PushUiState }) {
  if (state === "ios-needs-install") {
    return (
      <Alert variant="caution">
        <AlertTitle>Cài ứng dụng để nhận thông báo trên iPhone</AlertTitle>
        <AlertDescription>
          Bấm nút Chia sẻ của Safari, chọn &ldquo;Thêm vào MH chính&rdquo;. Cài VayShield vào Màn
          hình chính trước, mở từ biểu tượng đó, vào trang Người thân rồi mới nhập mã.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "denied") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Thông báo đang bị chặn. Bạn vẫn kết nối được, nhưng để nhận cảnh báo khi đóng tab, hãy mở
          lại quyền thông báo trong cài đặt của trình duyệt trước khi nhập mã.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "unsupported") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Trình duyệt này chưa hỗ trợ thông báo đẩy. Hãy giữ tab mở, hoặc để lại số điện thoại dự
          phòng.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "no-vapid-key") {
    return (
      <Alert variant="caution">
        <AlertDescription>
          Chưa bật thông báo trên trình duyệt này. Bạn vẫn kết nối được và nhận cảnh báo khi tab
          đang mở.
        </AlertDescription>
      </Alert>
    );
  }
  if (state === "ready") {
    return (
      <p className="text-sm text-muted-foreground">
        Khi bấm &ldquo;Kết nối bảo hộ&rdquo;, trình duyệt sẽ hỏi quyền gửi thông báo khẩn. Bạn có
        thể từ chối mà vẫn kết nối được.
      </p>
    );
  }
  return null;
}

interface GuardianWorkbenchProps {
  initialCode?: string;
  /** `/guardian?esc=<id>`: trang được mở từ thông báo đẩy của báo động này. */
  pushEscalationId?: string | null;
}

interface RescueReceipt {
  at: string;
  latencyMs: number;
  deliveredVia: string[];
  queued: boolean;
}

/**
 * Cổng người thân (/guardian): nhập mã ghép đôi, nhận báo động qua WebSocket
 * và gửi thẻ giải cứu lên máy người vay.
 */
export function GuardianWorkbench({
  initialCode = "",
  pushEscalationId = null,
}: GuardianWorkbenchProps) {
  const guardianSession = useVayShieldStore((s) => s.guardianSession);
  const setGuardianSession = useVayShieldStore((s) => s.setGuardianSession);

  const [pairingCode, setPairingCode] = useState(cleanPairingCode(initialCode));
  const [fallbackContact, setFallbackContact] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [activeAlert, setActiveAlert] = useState<EmergencyAlertPayload | null>(null);
  const [staleDigest, setStaleDigest] = useState<AlertDigestPayload | null>(null);
  const [isSendingRescue, setIsSendingRescue] = useState(false);
  const [rescueReceipt, setRescueReceipt] = useState<RescueReceipt | null>(null);
  const [escalations, setEscalations] = useState<Record<string, EscalationRecord>>({});

  const patchEscalation = (id: string, patch: Partial<EscalationRecord>, raisedAt?: string) =>
    setEscalations((prev) => {
      const base: EscalationRecord = prev[id] ?? {
        escalationId: id,
        raisedAt: raisedAt ?? new Date().toISOString(),
      };
      return { ...prev, [id]: { ...base, ...patch } };
    });

  const [pushState, setPushState] = useState<PushUiState>("checking");
  const [pushSent, setPushSent] = useState(false);

  const { speak } = useVietnameseVoice();

  // Đăng ký service worker khi vào /guardian (không xin quyền ở bước này) và theo dõi đổi quyền.
  useEffect(() => {
    const env = getBrowserPushEnv();
    if (!env) return;
    setPushState(derivePushState(env));
    if (getPushSupport(env) === "supported") void registerServiceWorker(env);
    return watchNotificationPermission(() => {
      const fresh = getBrowserPushEnv();
      if (fresh) setPushState(derivePushState(fresh));
    });
  }, []);

  const linkId = guardianSession?.linkId ?? null;
  useEffect(() => {
    if (!linkId) {
      setPushSent(false);
      return;
    }
    const flagged = readPushSentFlag(linkId);
    setPushSent(flagged);
    if (!flagged) return;
    // Cờ chỉ đáng tin nếu subscription còn và đúng key VAPID hiện tại.
    let cancelled = false;
    const env = getBrowserPushEnv();
    if (!env) return;
    void hasValidSubscription(env).then((check) => {
      if (cancelled || check !== "invalid") return;
      writePushSentFlag(linkId, false);
      setPushSent(false);
    });
    return () => {
      cancelled = true;
    };
  }, [linkId]);

  // Xin quyền + subscribe (chỉ gọi từ hành động ghép đôi). Quá hạn hoặc lỗi -> null.
  const attemptPush = async (): Promise<WebPushSubscription | null> => {
    const env = getBrowserPushEnv();
    if (!env) return null;
    if (getPushSupport(env) !== "supported") {
      setPushState(derivePushState(env));
      return null;
    }
    // Không timeout ở đây: người dùng có thể đọc hộp thoại quyền lâu; push.ts tự giới hạn pha subscribe.
    const sub = await subscribeForPush(env).catch(() => null);
    const after = getBrowserPushEnv();
    if (after) {
      const next = derivePushState(after);
      // Đã cấp quyền nhưng không có subscription dùng được (vd host ngoài allowlist).
      setPushState(!sub && next === "granted" ? "subscribe-failed" : next);
    }
    return sub;
  };

  useEffect(() => {
    if (initialCode && !pairingCode) {
      setPairingCode(cleanPairingCode(initialCode));
    }
  }, [initialCode, pairingCode]);

  const { status: wsStatus, reconnectNow } = useGuardianWebSocket({
    role: "GUARDIAN",
    enabled: Boolean(guardianSession?.token),
    guardianToken: guardianSession?.token ?? null,
    onEmergencyAlert: (alert) => {
      // S2-EC45: tin cũ > 45 phút (vd. máy mất mạng cả buổi) KHÔNG rung chuông SOS giữa đêm,
      // chỉ gom vào bản tin tóm tắt im lặng.
      if (isStaleAlert(alert.raised_at, Date.now())) {
        setStaleDigest((prev) => mergeAlertDigest(prev, digestFromStaleAlert(alert)));
        return;
      }
      setActiveAlert(alert);
      setRescueReceipt(null);
      patchEscalation(
        alert.escalation_id,
        {
          raisedAt: alert.raised_at,
          wsDeliveredAt: new Date().toISOString(),
          openedFromPush: pushEscalationId === alert.escalation_id,
        },
        alert.raised_at
      );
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
    onAlertAckSent: (escalationId, sentAtIso) => {
      const me = guardianSession?.guardianAlias?.trim();
      patchEscalation(escalationId, {
        ackAt: sentAtIso,
        ackBy: me ? `${me} (bạn)` : "Bạn",
      });
    },
    onAlertDigest: (digest) => setStaleDigest((prev) => mergeAlertDigest(prev, digest)),
  });

  const activeEscalation = activeAlert ? escalations[activeAlert.escalation_id] : undefined;

  const handleConfirmPair = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = cleanPairingCode(pairingCode);
    if (!isValidPairingCode(cleaned)) {
      setPairError("Vui lòng nhập đủ 6 ký tự mã ghép đôi.");
      return;
    }
    setIsConfirming(true);
    setPairError(null);
    try {
      const contactValue = fallbackContact.trim();
      // Từ chối quyền hoặc lỗi push KHÔNG chặn ghép đôi.
      const webpushSubscription = await attemptPush().catch(() => null);
      const send = (sub: WebPushSubscription | null) =>
        confirmFamilyPairing({
          pairing_code: cleaned,
          consent_accepted: true,
          webpush_subscription: sub,
          fallback_contact: contactValue
            ? {
                channel: contactValue.includes("@") ? "EMAIL" : "SMS",
                value: contactValue,
              }
            : null,
        });
      let sentSub = webpushSubscription;
      let res;
      try {
        res = await send(webpushSubscription);
      } catch (err) {
        // Backend từ chối host push -> thử lại đúng 1 lần không kèm push để khỏi khoá mã.
        if (webpushSubscription && isEndpointNotAllowed(err)) {
          sentSub = null;
          res = await send(null);
        } else {
          throw err;
        }
      }
      writePushSentFlag(res.link_id, Boolean(sentSub));
      setPushSent(Boolean(sentSub));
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
    const startedAt = performance.now();
    try {
      const res = await sendGuardianRescueCard(guardianSession.token, {
        card_type: cardType,
        escalation_id: activeAlert?.escalation_id ?? null,
      });
      setRescueReceipt({
        at: res.sent_at,
        latencyMs: Math.round(performance.now() - startedAt),
        deliveredVia: res.delivered_via ?? [],
        queued: res.queued,
      });
      toast.success("Đã gửi thẻ giải cứu tới máy người thân.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa gửi được thẻ giải cứu.");
    } finally {
      setIsSendingRescue(false);
    }
  };

  // Trạng thái 1: nhập mã ghép đôi
  if (!guardianSession) {
    return (
      <section className="space-y-6">
        <div className="space-y-2">
          <h1 className="type-display text-foreground">Nhập mã từ người thân</h1>
          <p className="text-base text-muted-foreground">
            Kết nối để nhận báo động nếu người thân gặp cuộc gọi lừa đảo chuyển tiền.
          </p>
        </div>

        <form onSubmit={handleConfirmPair} className="space-y-6">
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
              <p className="text-center text-sm font-medium text-danger" role="alert">
                {pairError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="guardian-fallback-contact">
              Số điện thoại hoặc email dự phòng (không bắt buộc)
            </Label>
            <Input
              id="guardian-fallback-contact"
              type="text"
              value={fallbackContact}
              onChange={(e) => setFallbackContact(e.target.value)}
              placeholder="0912345678 hoặc email@example.com"
              className="h-11"
            />
            <p className="text-sm text-muted-foreground">Dùng khi máy bạn mất mạng.</p>
          </div>

          <p className="border-l-4 border-l-safe bg-safe-soft px-3 py-2 text-sm text-foreground">
            <strong className="font-semibold">Riêng tư:</strong> bạn chỉ nhận báo động khi có dấu
            hiệu lừa đảo. Bạn không thấy số tiền vay hay lịch sử giao dịch của người thân.
          </p>

          <PairingPushNotice state={pushState} />

          <Button
            type="submit"
            size="lg"
            disabled={isConfirming || pairingCode.length < 6}
            className="w-full"
          >
            {isConfirming ? (
              <>
                <SpinnerGap size={20} className="animate-spin" aria-hidden="true" />
                Đang xác nhận...
              </>
            ) : (
              "Kết nối bảo hộ"
            )}
          </Button>
        </form>
      </section>
    );
  }

  // Trạng thái 2 & 3: màn hình trực và báo động
  const borrowerName = guardianSession.borrowerDisplayLabel || "Người thân";

  const receiptBlock = rescueReceipt && (
    <Alert variant="safe">
      <CheckCircle size={16} weight="fill" aria-hidden="true" />
      <AlertTitle>Đã gửi thẻ giải cứu lúc {formatClock(rescueReceipt.at)}</AlertTitle>
      <AlertDescription>
        {rescueReceipt.queued
          ? `Máy của ${borrowerName} đang mất mạng — thẻ sẽ hiện ngay khi máy kết nối lại.`
          : `Thẻ đã tới máy của ${borrowerName} sau ${formatLatency(rescueReceipt.latencyMs)}.`}
      </AlertDescription>
    </Alert>
  );

  // S2-EC45: bản tin tóm tắt IM LẶNG (không rung, không đọc to) cho cảnh báo cũ > 45 phút.
  const digestBlock = staleDigest && (
    <Alert variant="caution" data-testid="night-digest">
      <MoonStars size={16} aria-hidden="true" />
      <AlertTitle>Chế độ đêm · {staleDigest.stale_alert_count} cảnh báo cũ</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>{staleDigest.summary_vi}</p>
        {staleDigest.oldest_raised_at && (
          <p className="text-sm">
            Cũ nhất lúc {formatClock(staleDigest.oldest_raised_at)} — đã quá 45 phút nên VayShield
            không đổ chuông để tránh đánh thức cả nhà.
          </p>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => setStaleDigest(null)}>
          Đã xem
        </Button>
      </AlertDescription>
    </Alert>
  );

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="type-display text-foreground">Đang bảo hộ {borrowerName}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={wsStatus === "connected" ? "safe" : "caution"}>
            {wsStatus === "connected" ? "Trực tuyến" : "Mất kết nối"}
          </Badge>
          <p className="text-sm text-muted-foreground">
            {wsStatus === "connected"
              ? "Kênh báo động đang mở."
              : "Đang kết nối lại kênh báo động..."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {wsStatus !== "connected" && (
            <Button type="button" variant="outline" size="sm" onClick={reconnectNow}>
              Kết nối lại
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (guardianSession) writePushSentFlag(guardianSession.linkId, false);
              // Máy dùng chung không được nhận tiếp cảnh báo có nhãn người vay.
              const env = getBrowserPushEnv();
              if (env) void unsubscribePush(env).catch(() => {});
              setGuardianSession(null);
              setActiveAlert(null);
              setEscalations({});
              setStaleDigest(null);
              toast.info("Đã ngắt phiên bảo hộ trên máy này.");
            }}
          >
            <SignOut size={16} aria-hidden="true" />
            Thoát
          </Button>
        </div>
      </header>

      <PairedPushNotice state={pushState} sent={pushSent} />

      {activeAlert ? (
        <section className="space-y-4">
          <Alert variant="danger" className="border-l-4 border-l-danger p-4">
            <BellRinging size={20} weight="fill" aria-hidden="true" />
            <AlertTitle className="type-title">
              {activeAlert.headline_vi ||
                `${borrowerName} có dấu hiệu đang bị gọi điện lừa chuyển tiền`}
            </AlertTitle>
            <AlertDescription className="text-base">
              <p>{activeAlert.body_vi}</p>
              {activeAlert.detected_axes && activeAlert.detected_axes.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                  {activeAlert.detected_axes.map((axis) => (
                    <li key={axis}>{ONTOLOGY_AXIS_PLAIN_VI[axis] || axis}</li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>

          <div className="grid grid-cols-1 gap-3">
            <Button
              type="button"
              size="lg"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("CALL_ME_NOW")}
              className="w-full"
            >
              <PhoneCall size={20} aria-hidden="true" />
              Gửi thẻ &ldquo;Dừng lại, gọi cho con ngay&rdquo;
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("STOP_TRANSFER_NOW")}
              className="h-auto min-h-11 w-full whitespace-normal py-2"
            >
              Gửi thẻ &ldquo;Không chuyển tiền, chờ con kiểm tra&rdquo;
            </Button>
          </div>

          {receiptBlock}

          {activeEscalation && <EscalationTimeline record={activeEscalation} />}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActiveAlert(null)}
          >
            Đã xử lý xong, về màn hình trực
          </Button>
          {digestBlock}
        </section>
      ) : (
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="type-title text-foreground">Hiện chưa có cảnh báo</h2>
            <p className="text-base text-muted-foreground">
              Giữ tab này mở hoặc lưu ra màn hình chính. Khi {borrowerName} gặp cuộc gọi khả nghi,
              chuông báo sẽ vang lên tại đây. Bạn cũng có thể gửi thẻ giải cứu bất cứ lúc nào.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("CALL_ME_NOW")}
            >
              Nhắc {borrowerName} gọi lại ngay
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSendingRescue}
              onClick={() => void handleSendRescue("STOP_TRANSFER_NOW")}
            >
              Nhắc đừng vội chuyển tiền
            </Button>
          </div>

          {receiptBlock}

          {digestBlock}
        </section>
      )}

      <p className="text-sm text-muted-foreground">
        Cần hỗ trợ khẩn cho người thân?{" "}
        <Link href="/triage" className="font-medium text-primary underline-offset-2 hover:underline">
          Mở cấp cứu 60 phút
        </Link>
      </p>
    </div>
  );
}

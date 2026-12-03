/**
 * Dòng thời gian leo thang báo động người vay → người thân (File 4 §4.2(C),
 * contracts/ws-protocol.json `x-escalation-cascade`): WebSocket ∥ Web Push → ACK trong 10 giây,
 * quá hạn → SMS/Email dự phòng. Hàm thuần, không I/O, để cả trang người thân lẫn người vay dùng chung.
 *
 * Kèm bộ lọc "chế độ đêm" S2-EC45 (File 2 #45): cảnh báo cũ hơn 45 phút không rung chuông SOS
 * mà gom thành 1 bản tin tóm tắt im lặng.
 */
import type {
  AlertDigestPayload,
  EmergencyAlertPayload,
  EscalationAcknowledgedPayload,
  EscalationChannel,
  EscalationFallbackPayload,
} from "@/lib/sse-types";

/** contracts/ws-protocol.json → x-escalation-cascade.ack_timeout_s */
export const ACK_TIMEOUT_S = 10;
/** S2-EC45: quá 45 phút là tin cũ. */
export const STALE_ALERT_AFTER_MS = 45 * 60 * 1000;

export type FallbackReason = EscalationFallbackPayload["reason"];

export interface EscalationRecord {
  escalationId: string;
  /** Thời điểm phát báo động (raised_at của server, hoặc giờ máy người vay khi bấm). */
  raisedAt: string;
  /** Người thân nhận frame EVENT_EMERGENCY_ALERT qua WebSocket lúc nào (chỉ biết ở máy người thân). */
  wsDeliveredAt?: string | null;
  /** Người thân mở trang từ thông báo đẩy (`/guardian?esc=<id>`). */
  openedFromPush?: boolean;
  ackAt?: string | null;
  ackBy?: string | null;
  ackLatencyMs?: number | null;
  fallback?: { channel: EscalationChannel; reason: FallbackReason; at: string } | null;
}

export type TimelineStepKey = "RAISED" | "WEBSOCKET" | "WEB_PUSH" | "ACK" | "FALLBACK";
export type TimelineStepStatus = "done" | "waiting" | "skipped" | "cancelled" | "failed";

export interface TimelineStep {
  key: TimelineStepKey;
  label: string;
  status: TimelineStepStatus;
  at: string | null;
  detail: string;
}

const FALLBACK_REASON_VI: Record<FallbackReason, string> = {
  ACK_TIMEOUT: `Quá ${ACK_TIMEOUT_S} giây chưa ai xác nhận`,
  PUSH_EXPIRED_410: "Đăng ký thông báo đẩy đã hết hạn",
  NO_LIVE_SOCKET: "Máy người thân không mở ứng dụng",
};

function channelVi(channel: EscalationChannel): string {
  switch (channel) {
    case "SMS":
      return "tin nhắn SMS";
    case "EMAIL":
      return "email";
    case "WEB_PUSH":
      return "thông báo đẩy";
    default:
      return "ứng dụng";
  }
}

function ms(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Dựng 5 bước WS → Push → ACK → SMS/Email từ những gì đã biết. `nowMs` để quyết định "đang chờ" hay "quá hạn". */
export function buildEscalationTimeline(rec: EscalationRecord, nowMs: number): TimelineStep[] {
  const raisedMs = ms(rec.raisedAt);
  const ackMs = ms(rec.ackAt);
  const deadlineMs = raisedMs === null ? null : raisedMs + ACK_TIMEOUT_S * 1000;
  const fb = rec.fallback ?? null;
  const acked = Boolean(rec.ackAt);
  const ackedInTime = acked && deadlineMs !== null && ackMs !== null && ackMs <= deadlineMs;

  const steps: TimelineStep[] = [
    {
      key: "RAISED",
      label: "Phát báo động",
      status: "done",
      at: rec.raisedAt,
      detail: "Không kèm số tiền vay hay tên công ty vay.",
    },
  ];

  // 1) WebSocket
  if (rec.wsDeliveredAt) {
    steps.push({
      key: "WEBSOCKET",
      label: "Qua ứng dụng đang mở",
      status: "done",
      at: rec.wsDeliveredAt,
      detail: "Chuông báo đã vang trên máy người thân.",
    });
  } else if (fb?.reason === "NO_LIVE_SOCKET") {
    steps.push({
      key: "WEBSOCKET",
      label: "Qua ứng dụng đang mở",
      status: "failed",
      at: null,
      detail: FALLBACK_REASON_VI.NO_LIVE_SOCKET,
    });
  } else {
    steps.push({
      key: "WEBSOCKET",
      label: "Qua ứng dụng đang mở",
      status: acked ? "done" : "waiting",
      at: null,
      detail: acked ? "Người thân đã nhận trên ứng dụng." : "Đang gửi tới máy người thân...",
    });
  }

  // 2) Web Push (gửi song song với WS)
  if (rec.openedFromPush) {
    steps.push({
      key: "WEB_PUSH",
      label: "Thông báo đẩy",
      status: "done",
      at: null,
      detail: "Người thân mở ứng dụng từ thông báo.",
    });
  } else if (fb?.reason === "PUSH_EXPIRED_410") {
    steps.push({
      key: "WEB_PUSH",
      label: "Thông báo đẩy",
      status: "failed",
      at: null,
      detail: FALLBACK_REASON_VI.PUSH_EXPIRED_410,
    });
  } else if (acked) {
    steps.push({
      key: "WEB_PUSH",
      label: "Thông báo đẩy",
      status: "skipped",
      at: null,
      detail: "Không cần — người thân đã nhận qua ứng dụng.",
    });
  } else {
    steps.push({
      key: "WEB_PUSH",
      label: "Thông báo đẩy",
      status: "waiting",
      at: null,
      detail: "Gửi song song nếu người thân đã cho phép thông báo.",
    });
  }

  // 3) ACK
  if (acked) {
    const who = rec.ackBy?.trim() || "Người thân";
    const latency =
      rec.ackLatencyMs ?? (raisedMs !== null && ackMs !== null ? Math.max(0, ackMs - raisedMs) : null);
    steps.push({
      key: "ACK",
      label: "Xác nhận đã đọc",
      status: "done",
      at: rec.ackAt ?? null,
      detail:
        latency !== null
          ? `${who} xác nhận sau ${formatLatency(latency)}.`
          : `${who} đã xác nhận.`,
    });
  } else if (fb) {
    steps.push({
      key: "ACK",
      label: "Xác nhận đã đọc",
      status: "failed",
      at: null,
      detail: FALLBACK_REASON_VI[fb.reason],
    });
  } else {
    const leftS =
      deadlineMs === null ? ACK_TIMEOUT_S : Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
    steps.push({
      key: "ACK",
      label: "Xác nhận đã đọc",
      status: "waiting",
      at: null,
      detail: leftS > 0 ? `Chờ người thân xác nhận (còn ${leftS} giây).` : "Đã quá hạn xác nhận.",
    });
  }

  // 4) SMS / Email dự phòng
  if (fb && (fb.channel === "SMS" || fb.channel === "EMAIL")) {
    steps.push({
      key: "FALLBACK",
      label: "Tin nhắn dự phòng",
      status: "done",
      at: fb.at,
      detail: `Đã gửi ${channelVi(fb.channel)} khẩn (${FALLBACK_REASON_VI[fb.reason].toLowerCase()}).`,
    });
  } else if (ackedInTime) {
    steps.push({
      key: "FALLBACK",
      label: "Tin nhắn dự phòng",
      status: "cancelled",
      at: null,
      detail: `Đã hủy vì người thân xác nhận trong ${ACK_TIMEOUT_S} giây.`,
    });
  } else if (acked) {
    steps.push({
      key: "FALLBACK",
      label: "Tin nhắn dự phòng",
      status: "skipped",
      at: null,
      detail: "Người thân đã xác nhận, không cần gửi thêm.",
    });
  } else {
    steps.push({
      key: "FALLBACK",
      label: "Tin nhắn dự phòng",
      status: "waiting",
      at: null,
      detail: `Sẽ gửi SMS/Email nếu quá ${ACK_TIMEOUT_S} giây chưa ai xác nhận.`,
    });
  }

  return steps;
}

export function formatLatency(latencyMs: number): string {
  if (latencyMs < 1000) return `${Math.round(latencyMs)} ms`;
  return `${(latencyMs / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giây`;
}

export function formatClock(iso: string | null | undefined): string {
  const t = ms(iso);
  if (t === null) return "";
  return new Date(t).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

// --- cập nhật bản ghi (bất biến) -----------------------------------------------------------

export function applyAck(
  rec: EscalationRecord | undefined,
  ack: EscalationAcknowledgedPayload,
  atIso: string
): EscalationRecord {
  const base: EscalationRecord = rec ?? { escalationId: ack.escalation_id, raisedAt: atIso };
  // Chỉ người thân ĐẦU TIÊN được ghi nhận (backend cũng chỉ phát 1 lần).
  if (base.ackAt) return base;
  const raisedAt =
    rec === undefined ? new Date(Date.parse(atIso) - ack.ack_latency_ms).toISOString() : base.raisedAt;
  return {
    ...base,
    raisedAt,
    ackAt: atIso,
    ackBy: ack.guardian_alias,
    ackLatencyMs: ack.ack_latency_ms,
  };
}

export function applyFallback(
  rec: EscalationRecord | undefined,
  fb: EscalationFallbackPayload,
  atIso: string
): EscalationRecord {
  const base: EscalationRecord = rec ?? { escalationId: fb.escalation_id, raisedAt: atIso };
  return { ...base, fallback: { channel: fb.channel, reason: fb.reason, at: atIso } };
}

// --- S2-EC45: chế độ đêm --------------------------------------------------------------------

export function isStaleAlert(raisedAtIso: string, nowMs: number): boolean {
  const t = ms(raisedAtIso);
  if (t === null) return false;
  return nowMs - t > STALE_ALERT_AFTER_MS;
}

/** Gộp thêm bản tin/cảnh báo cũ vào bản tin tóm tắt im lặng đang hiển thị. */
export function mergeAlertDigest(
  prev: AlertDigestPayload | null,
  next: AlertDigestPayload
): AlertDigestPayload {
  if (!prev) return next;
  const count = prev.stale_alert_count + next.stale_alert_count;
  const times = [prev.oldest_raised_at, next.oldest_raised_at]
    .map((x) => ms(x))
    .filter((x): x is number => x !== null);
  return {
    stale_alert_count: count,
    oldest_raised_at: times.length ? new Date(Math.min(...times)).toISOString() : null,
    summary_vi: `Có ${count} cảnh báo cũ đã được ghi nhận khi bạn vắng mặt. Hãy hỏi thăm người thân của bạn.`,
  };
}

/** Cảnh báo cũ lọt tới máy (vd. phát lại muộn) → đổi thành 1 mục tóm tắt, không rung chuông. */
export function digestFromStaleAlert(alert: EmergencyAlertPayload): AlertDigestPayload {
  return {
    stale_alert_count: 1,
    oldest_raised_at: alert.raised_at,
    summary_vi: "Có 1 cảnh báo cũ đã được ghi nhận. Hãy hỏi thăm người thân của bạn.",
  };
}

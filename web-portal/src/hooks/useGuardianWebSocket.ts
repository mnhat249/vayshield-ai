"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchBorrowerWsTicket,
  fetchGuardianWsTicket,
  getWsUrl,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import type {
  AlertDigestPayload,
  EmergencyAlertPayload,
  EscalationAcknowledgedPayload,
  EscalationFallbackPayload,
  GuardianServerFrame,
  RescueCardDeliveredPayload,
  ServerErrorPayload,
} from "@/lib/sse-types";
import type {
  WsWorkerCommand,
  WsWorkerEvent,
} from "@/workers/guardian-ws.worker";

export type WsConnectionStatus = "idle" | "connecting" | "connected" | "reconnecting" | "error";

interface UseGuardianWebSocketOptions {
  role: "BORROWER" | "GUARDIAN";
  enabled: boolean;
  borrowerAuth?: BorrowerAuthOptions;
  guardianToken?: string | null;
  onEmergencyAlert?: (alert: EmergencyAlertPayload) => void;
  /** Người thân: đã gửi CLIENT_ALERT_ACK (giờ máy, ISO) — để hiện "ai đã xác nhận, lúc nào". */
  onAlertAckSent?: (escalationId: string, sentAtIso: string) => void;
  /** `sentAt` = `sent_at` của frame (giữ nguyên khi server phát lại thẻ đã xếp hàng — S2-EC45). */
  onRescueCard?: (card: RescueCardDeliveredPayload, sentAt?: string) => void;
  onEscalationAck?: (ack: EscalationAcknowledgedPayload) => void;
  onEscalationFallback?: (fb: EscalationFallbackPayload) => void;
  onAlertDigest?: (digest: AlertDigestPayload) => void;
  onServerError?: (err: ServerErrorPayload) => void;
}

const BROADCAST_CHANNEL = "vayshield_realtime_sync_v1";

export function useGuardianWebSocket(options: UseGuardianWebSocketOptions) {
  const [status, setStatus] = useState<WsConnectionStatus>("idle");
  const [lastError, setLastError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef(0);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const sendFrame = useCallback((type: string, payload: Record<string, unknown>) => {
    workerRef.current?.postMessage({
      kind: "SEND_FRAME",
      type,
      payload,
    } satisfies WsWorkerCommand);
  }, []);

  const connectWithFreshTicket = useCallback(async () => {
    const opts = callbacksRef.current;
    if (!opts.enabled) return;
    if (opts.role === "GUARDIAN" && !opts.guardianToken) return;

    setStatus(retryAttemptRef.current > 0 ? "reconnecting" : "connecting");
    try {
      const ticketRes =
        opts.role === "GUARDIAN"
          ? await fetchGuardianWsTicket(opts.guardianToken!)
          : await fetchBorrowerWsTicket(opts.borrowerAuth);
      const url = getWsUrl(ticketRes.ws_path, ticketRes.ticket);
      workerRef.current?.postMessage({ kind: "CONNECT", url } satisfies WsWorkerCommand);
    } catch (err) {
      setStatus("error");
      setLastError(
        err instanceof Error ? err.message : "Chưa kết nối được máy chủ trực tuyến."
      );
      const delayMs = Math.min(15_000, 1500 * 2 ** Math.min(retryAttemptRef.current, 4));
      retryAttemptRef.current += 1;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = setTimeout(() => {
        void connectWithFreshTicket();
      }, delayMs);
    }
  }, []);

  useEffect(() => {
    if (!options.enabled || (options.role === "GUARDIAN" && !options.guardianToken)) {
      setStatus("idle");
      return;
    }

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(BROADCAST_CHANNEL);
      channel.onmessage = (
        evt: MessageEvent<{ kind: string; payload: unknown; sentAt?: string }>
      ) => {
        if (evt.data?.kind === "RESCUE_CARD" && callbacksRef.current.role === "BORROWER") {
          callbacksRef.current.onRescueCard?.(
            evt.data.payload as RescueCardDeliveredPayload,
            evt.data.sentAt
          );
        }
      };
    }

    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("../workers/guardian-ws.worker.ts", import.meta.url)
      );
    } catch {
      setStatus("error");
      return () => {
        channel?.close();
      };
    }
    workerRef.current = worker;

    const handleFrame = (frame: GuardianServerFrame) => {
      const cb = callbacksRef.current;
      switch (frame.type) {
        case "SERVER_HELLO":
          retryAttemptRef.current = 0;
          setStatus("connected");
          setLastError(null);
          break;
        case "EVENT_EMERGENCY_ALERT":
          if (cb.role === "GUARDIAN") {
            // Trả ACK ngay trong <300ms để hủy SMS dự phòng (contracts/ws-protocol.json)
            sendFrame("CLIENT_ALERT_ACK", { escalation_id: frame.payload.escalation_id });
          }
          cb.onEmergencyAlert?.(frame.payload);
          if (cb.role === "GUARDIAN") {
            cb.onAlertAckSent?.(frame.payload.escalation_id, new Date().toISOString());
          }
          break;
        case "EVENT_RESCUE_CARD":
          if (cb.role === "BORROWER") {
            sendFrame("CLIENT_RESCUE_CARD_ACK", {
              rescue_card_id: frame.payload.rescue_card_id,
            });
            channel?.postMessage({ kind: "RESCUE_CARD", payload: frame.payload, sentAt: frame.sent_at });
          }
          cb.onRescueCard?.(frame.payload, frame.sent_at);
          break;
        case "EVENT_ESCALATION_ACKNOWLEDGED":
          cb.onEscalationAck?.(frame.payload);
          break;
        case "EVENT_ESCALATION_FALLBACK":
          cb.onEscalationFallback?.(frame.payload);
          break;
        case "EVENT_ALERT_DIGEST":
          cb.onAlertDigest?.(frame.payload);
          break;
        case "SERVER_ERROR":
          setLastError(frame.payload.message_vi);
          cb.onServerError?.(frame.payload);
          break;
        default:
          break;
      }
    };

    worker.onmessage = (event: MessageEvent<WsWorkerEvent>) => {
      const msg = event.data;
      if (msg.kind === "STATUS") {
        if (msg.status === "connected") setStatus("connected");
        else if (msg.status === "connecting") setStatus("connecting");
        else setStatus("reconnecting");
      } else if (msg.kind === "FRAME") {
        handleFrame(msg.frame);
      } else if (msg.kind === "NEED_RECONNECT") {
        // EC-DB12: MỌI lần kết nối lại đều phải xin vé mới
        const delayMs = Math.min(12_000, 1000 * 2 ** Math.min(retryAttemptRef.current, 4));
        retryAttemptRef.current += 1;
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = setTimeout(() => {
          void connectWithFreshTicket();
        }, delayMs);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && status !== "connected") {
        void connectWithFreshTicket();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    void connectWithFreshTicket();

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      worker?.postMessage({ kind: "DISCONNECT" } satisfies WsWorkerCommand);
      worker?.terminate();
      workerRef.current = null;
      channel?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.enabled, options.role, options.guardianToken, connectWithFreshTicket, sendFrame]);

  return {
    status,
    lastError,
    reconnectNow: connectWithFreshTicket,
  };
}

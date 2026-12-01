"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/lib/api-client";
import { fetchOpsStreamTicket, loginOpsToken } from "@/lib/ops-api";
import type { OpsThreatSignalEvent } from "@/lib/sse-types";
import { useOpsStore } from "@/stores/useOpsStore";

export type OpsFeedStatus = "idle" | "connecting" | "live" | "reconnecting" | "error";

interface UseOpsLiveFeedOptions {
  enabled: boolean;
  onSignal: (signal: OpsThreatSignalEvent) => void;
}

/**
 * Kết nối SSE Live Threat Feed (`GET /api/v1/ops/stream-ticket` → `EventSource /api/v1/ops/live-feed?ticket=...`).
 * - Xin vé 1 lần mới ở MỌI lần kết nối lại (EC-DB12).
 * - Tự gia hạn JWT ngầm bằng refresh_token trước khi hết hạn (EC-OPS15).
 */
export function useOpsLiveFeed({ enabled, onSignal }: UseOpsLiveFeedOptions) {
  const session = useOpsStore((s) => s.session);
  const setSession = useOpsStore((s) => s.setSession);

  const [status, setStatus] = useState<OpsFeedStatus>("idle");
  const [lastError, setLastError] = useState<string | null>(null);

  const esRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const onSignalRef = useRef(onSignal);
  onSignalRef.current = onSignal;

  const ensureValidAccessToken = useCallback(async (): Promise<string | null> => {
    const current = useOpsStore.getState().session;
    if (!current) return null;
    if (current.expiresAtMs - Date.now() > 45_000) {
      return current.accessToken;
    }
    try {
      const refreshed = await loginOpsToken({
        grant_type: "refresh_token",
        refresh_token: current.refreshToken,
      });
      const updated = {
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token,
        expiresAtMs: Date.now() + refreshed.expires_in * 1000,
        roles: refreshed.roles,
        isJudge: current.isJudge,
      };
      setSession(updated);
      return updated.accessToken;
    } catch {
      return current.accessToken;
    }
  }, [setSession]);

  const connect = useCallback(async () => {
    if (!enabled) return;
    if (typeof EventSource === "undefined") {
      setStatus("error");
      return;
    }
    const token = await ensureValidAccessToken();
    if (!token) {
      setStatus("idle");
      return;
    }

    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    setStatus(retryCountRef.current > 0 ? "reconnecting" : "connecting");
    try {
      const ticketRes = await fetchOpsStreamTicket(token);
      const url = `${getApiBaseUrl()}${ticketRes.stream_path}`;
      const es = new EventSource(url);
      esRef.current = es;

      es.onopen = () => {
        retryCountRef.current = 0;
        setStatus("live");
        setLastError(null);
      };

      es.addEventListener("ops.threat_signal", (event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent<string>).data) as OpsThreatSignalEvent;
          onSignalRef.current(parsed);
        } catch {
          // bỏ qua khung lỗi định dạng
        }
      });

      es.onerror = () => {
        es.close();
        if (esRef.current === es) {
          esRef.current = null;
        }
        setStatus("reconnecting");
        const delayMs = Math.min(15_000, 1500 * 2 ** Math.min(retryCountRef.current, 4));
        retryCountRef.current += 1;
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          void connect();
        }, delayMs);
      };
    } catch (err) {
      setStatus("error");
      setLastError(
        err instanceof Error ? err.message : "Chưa kết nối được luồng trực tuyến Ops."
      );
      const delayMs = Math.min(15_000, 2000 * 2 ** Math.min(retryCountRef.current, 4));
      retryCountRef.current += 1;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        void connect();
      }, delayMs);
    }
  }, [enabled, ensureValidAccessToken]);

  useEffect(() => {
    if (!enabled || !session?.accessToken) {
      setStatus("idle");
      return;
    }
    void connect();
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [connect, enabled, session?.accessToken]);

  return {
    status,
    lastError,
    reconnect: connect,
  };
}

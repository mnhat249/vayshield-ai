"use client";

import { create } from "zustand";
import {
  applyAck,
  applyFallback,
  type EscalationRecord,
} from "@/lib/escalation-timeline";
import type {
  EscalationAcknowledgedPayload,
  EscalationFallbackPayload,
} from "@/lib/sse-types";

/**
 * Báo động đã gửi từ máy người vay (chỉ trong bộ nhớ phiên, không lưu xuống ổ đĩa):
 * nhận EVENT_ESCALATION_ACKNOWLEDGED / EVENT_ESCALATION_FALLBACK để dựng dòng thời gian.
 */
interface EscalationState {
  records: Record<string, EscalationRecord>;
  latestId: string | null;
  startEscalation: (escalationId: string, raisedAtIso: string) => void;
  receiveAck: (ack: EscalationAcknowledgedPayload, atIso?: string) => void;
  receiveFallback: (fb: EscalationFallbackPayload, atIso?: string) => void;
  reset: () => void;
}

export const useEscalationStore = create<EscalationState>((set) => ({
  records: {},
  latestId: null,
  startEscalation: (escalationId, raisedAtIso) =>
    set((s) => {
      const prev = s.records[escalationId];
      // ACK qua WS có thể tới TRƯỚC phản hồi HTTP 202 → giữ ACK, chỉ sửa giờ phát.
      const next: EscalationRecord = prev
        ? { ...prev, raisedAt: raisedAtIso }
        : { escalationId, raisedAt: raisedAtIso };
      return { records: { ...s.records, [escalationId]: next }, latestId: escalationId };
    }),
  receiveAck: (ack, atIso = new Date().toISOString()) =>
    set((s) => ({
      records: {
        ...s.records,
        [ack.escalation_id]: applyAck(s.records[ack.escalation_id], ack, atIso),
      },
      latestId: s.latestId ?? ack.escalation_id,
    })),
  receiveFallback: (fb, atIso = new Date().toISOString()) =>
    set((s) => ({
      records: {
        ...s.records,
        [fb.escalation_id]: applyFallback(s.records[fb.escalation_id], fb, atIso),
      },
      latestId: s.latestId ?? fb.escalation_id,
    })),
  reset: () => set({ records: {}, latestId: null }),
}));

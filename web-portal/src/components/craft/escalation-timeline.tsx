"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  buildEscalationTimeline,
  formatClock,
  type EscalationRecord,
  type TimelineStepStatus,
} from "@/lib/escalation-timeline";

const STATUS_BADGE: Record<
  TimelineStepStatus,
  { label: string; variant: "safe" | "caution" | "outline" | "secondary" | "danger" }
> = {
  done: { label: "Xong", variant: "safe" },
  waiting: { label: "Đang chờ", variant: "caution" },
  skipped: { label: "Không cần", variant: "outline" },
  cancelled: { label: "Đã hủy", variant: "secondary" },
  failed: { label: "Không tới", variant: "danger" },
};

interface EscalationTimelineProps {
  record: EscalationRecord;
  title?: string;
  /** Cho test: cố định "bây giờ". */
  nowMs?: number;
}

/** Dòng thời gian WS → Thông báo đẩy → Xác nhận → SMS/Email (contracts/ws-protocol.json). */
export function EscalationTimeline({
  record,
  title = "Đường đi của báo động",
  nowMs,
}: EscalationTimelineProps) {
  const [tick, setTick] = useState(() => Date.now());
  const now = nowMs ?? tick;
  const steps = buildEscalationTimeline(record, now);
  const hasWaiting = steps.some((s) => s.status === "waiting");

  useEffect(() => {
    if (nowMs !== undefined || !hasWaiting) return;
    const id = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [nowMs, hasWaiting]);

  return (
    <section aria-label={title} className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="type-heading text-foreground">{title}</h2>
      <ol className="space-y-3">
        {steps.map((step, idx) => {
          const badge = STATUS_BADGE[step.status];
          const clock = formatClock(step.at);
          return (
            <li
              key={step.key}
              data-step={step.key}
              data-status={step.status}
              className="flex items-start gap-3 border-l-2 border-l-border pl-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  <span className="text-muted-foreground tabular-nums">{idx + 1}.</span>
                  {step.label}
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                  {clock && (
                    <time dateTime={step.at ?? undefined} className="text-xs text-muted-foreground tabular-nums">
                      {clock}
                    </time>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">{step.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

"use client";

import { Check, CircleNotch } from "@phosphor-icons/react";
import { Card } from "@/components/ui/card";
import { SCAN_PHASE_STEPS } from "@/lib/microcopy";
import { cn } from "@/lib/utils";

interface SseTimelineProps {
  completedStepCount: number;
  status: "sanitizing" | "streaming";
}

/**
 * Danh sách các bước kiểm tra đang chạy: bước hiện tại quay, bước xong có dấu tick.
 */
export function SseTimeline({ completedStepCount, status }: SseTimelineProps) {
  const activeIdx =
    status === "sanitizing" ? 0 : Math.min(completedStepCount, SCAN_PHASE_STEPS.length - 1);

  return (
    <Card aria-live="polite">
      <div className="flex items-baseline justify-between gap-3 px-(--card-spacing)">
        <h2 className="type-heading text-foreground">Đang kiểm tra hợp đồng</h2>
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          {completedStepCount} / {SCAN_PHASE_STEPS.length}
        </span>
      </div>

      <ol className="space-y-3 px-(--card-spacing)">
        {SCAN_PHASE_STEPS.map((step, index) => {
          const isDone = index < completedStepCount;
          const isCurrent = index === activeIdx && !isDone;
          return (
            <li key={step.key} className="flex items-center gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center">
                {isDone ? (
                  <Check size={16} weight="bold" className="text-safe" />
                ) : isCurrent ? (
                  <CircleNotch size={16} weight="bold" className="animate-spin text-primary" />
                ) : (
                  <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                )}
              </span>
              <span
                className={cn(
                  "text-sm",
                  isDone || isCurrent ? "font-medium text-foreground" : "text-muted-foreground"
                )}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

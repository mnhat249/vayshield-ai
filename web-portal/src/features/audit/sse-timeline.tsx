"use client";

import { motion } from "motion/react";
import { CheckCircle, CircleDashed, SpinnerGap } from "@phosphor-icons/react";
import { SCAN_PHASE_STEPS } from "@/lib/microcopy";
import { cn } from "@/lib/utils";

interface SseTimelineProps {
  completedStepCount: number;
  status: "sanitizing" | "streaming";
}

/**
 * Dòng thời gian kiểm tra 5 pha SSE trực tiếp (cảm hứng OpenStatus + Motion Primitives).
 * Hiển thị minh bạch từng bước xử lý để người mới thấy rõ app đang làm gì.
 */
export function SseTimeline({ completedStepCount, status }: SseTimelineProps) {
  const activeIdx = status === "sanitizing" ? 0 : Math.min(completedStepCount, SCAN_PHASE_STEPS.length - 1);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="surface-paper rounded-2xl p-6"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
            Đang kiểm tra tự động · 5 bước minh bạch
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-foreground">
            VayShield đang soi điều khoản và tính lãi thật giúp bạn...
          </h2>
        </div>
        <span className="tabular-nums-mono rounded-full border border-[#0B4F4A]/20 bg-[#E7F3F1] px-3 py-1 text-xs font-extrabold text-[#0B4F4A]">
          {completedStepCount} / {SCAN_PHASE_STEPS.length}
        </span>
      </div>

      <ol className="mt-5 space-y-3">
        {SCAN_PHASE_STEPS.map((step, index) => {
          const isDone = index < completedStepCount;
          const isCurrent = index === activeIdx && !isDone;
          return (
            <motion.li
              key={step.key}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.04 }}
              className={cn(
                "flex items-center gap-3.5 rounded-xl border px-4 py-3 transition-colors",
                isDone
                  ? "border-[#B2E0CE] bg-[#ECF8F3]/75"
                  : isCurrent
                    ? "border-[#0B4F4A]/40 bg-[#E7F3F1]/60"
                    : "border-border/70 bg-[#FAF8F4]"
              )}
            >
              <div className="shrink-0">
                {isDone ? (
                  <CheckCircle size={22} weight="fill" className="text-[#157F5C]" />
                ) : isCurrent ? (
                  <SpinnerGap size={22} weight="bold" className="animate-spin text-[#0B4F4A]" />
                ) : (
                  <CircleDashed size={22} weight="duotone" className="text-muted-foreground/50" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-sm font-bold",
                    isDone
                      ? "text-[#157F5C]"
                      : isCurrent
                        ? "text-[#0B4F4A]"
                        : "text-muted-foreground"
                  )}
                >
                  {step.label}
                </p>
              </div>
              <span className="tabular-nums-mono text-xs font-semibold text-muted-foreground">
                0{index + 1}
              </span>
            </motion.li>
          );
        })}
      </ol>
    </motion.section>
  );
}

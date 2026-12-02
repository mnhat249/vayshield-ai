"use client";

import NumberFlow from "@number-flow/react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

interface NumberTickerProps {
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  className?: string;
}

/**
 * Con số lăn khi giá trị đổi (dựa trên barvian/number-flow).
 * Khi người dùng bật "giảm chuyển động" thì hiển thị thẳng giá trị cuối.
 */
export function NumberTicker({
  value,
  suffix = "",
  prefix = "",
  decimals = 0,
  className,
}: NumberTickerProps) {
  const reduceMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;

  if (reduceMotion) {
    const formatted = new Intl.NumberFormat("vi-VN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(safeValue);
    return (
      <span className={cn("inline-flex items-baseline tabular-nums", className)}>
        {prefix}
        {formatted}
        {suffix}
      </span>
    );
  }

  return (
    <NumberFlow
      value={safeValue}
      locales="vi-VN"
      prefix={prefix}
      suffix={suffix}
      format={{
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }}
      className={cn("inline-flex items-baseline tabular-nums", className)}
    />
  );
}

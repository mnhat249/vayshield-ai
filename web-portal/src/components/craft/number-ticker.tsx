"use client";

import NumberFlow from "@number-flow/react";
import { cn } from "@/lib/utils";

interface NumberTickerProps {
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  className?: string;
}

/**
 * Con số lăn cơ học mượt như Apple Wallet / Wise (dựa trên barvian/number-flow).
 * Dùng cho tiền VND, % APR thật, số ngày công và đồng hồ đếm ngược bình tĩnh.
 */
export function NumberTicker({
  value,
  suffix = "",
  prefix = "",
  decimals = 0,
  className,
}: NumberTickerProps) {
  const safeValue = Number.isFinite(value) ? value : 0;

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
      className={cn("tabular-nums-mono inline-flex items-baseline", className)}
    />
  );
}

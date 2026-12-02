"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatVnd } from "@/lib/vnd-words";

interface AprComparisonBarsProps {
  realAprPercent: number | null;
  isAdvanceFeeScam?: boolean;
  className?: string;
}

/**
 * Thanh so sánh: trần lãi dân sự 20%/năm, ngưỡng hình sự 100%/năm
 * và lãi suất thực tế của khoản vay.
 */
export function AprComparisonBars({
  realAprPercent,
  isAdvanceFeeScam = false,
  className,
}: AprComparisonBarsProps) {
  const civilCap = 20;
  const criminalThreshold = 100;
  const displayApr = isAdvanceFeeScam ? 999 : Math.max(0, realAprPercent ?? 0);
  const scaleMax = Math.max(120, Math.min(displayApr, 1000));

  const rows = [
    {
      label: "Trần lãi dân sự (Điều 468 BLDS 2015)",
      valueLabel: "20% / năm",
      widthPct: Math.max(6, Math.min(100, (civilCap / scaleMax) * 100)),
      barClass: "bg-safe",
      textClass: "text-safe",
    },
    {
      label: "Ngưỡng dấu hiệu hình sự (Điều 201 BLHS)",
      valueLabel: "100% / năm",
      widthPct: Math.max(14, Math.min(100, (criminalThreshold / scaleMax) * 100)),
      barClass: "bg-caution",
      textClass: "text-caution",
    },
    {
      label: "Lãi thực tế của khoản vay này",
      valueLabel: isAdvanceFeeScam
        ? "Vô cực (Thu phí trước)"
        : realAprPercent !== null
          ? `${realAprPercent.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}% / năm`
          : "Chưa đủ dữ kiện",
      widthPct: isAdvanceFeeScam
        ? 100
        : realAprPercent !== null
          ? Math.max(8, Math.min(100, (Math.min(displayApr, scaleMax) / scaleMax) * 100))
          : 12,
      barClass:
        isAdvanceFeeScam || displayApr >= 100
          ? "bg-danger"
          : displayApr > 20
            ? "bg-caution"
            : "bg-primary",
      textClass:
        isAdvanceFeeScam || displayApr >= 100
          ? "text-danger"
          : displayApr > 20
            ? "text-caution"
            : "text-primary",
    },
  ];

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="type-heading">So sánh với ngưỡng luật Việt Nam</p>
        <span className="text-xs text-muted-foreground">Đơn vị: % / năm</span>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-foreground">{row.label}</span>
              <span className={cn("shrink-0 font-medium tabular-nums", row.textClass)}>
                {row.valueLabel}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none",
                  row.barClass
                )}
                style={{ width: `${row.widthPct}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface CashflowGapCardProps {
  nominalVnd: number | null;
  netDisbursedVnd: number | null;
  upfrontFeeVnd?: number | null;
  /** Hàng bổ sung (`<div>` chứa dt/dd) nối tiếp cùng danh sách. */
  children?: ReactNode;
}

/**
 * Danh sách đối chiếu số tiền ghi trên giấy vs số tiền thực nhận về tay.
 */
export function CashflowGapCard({
  nominalVnd,
  netDisbursedVnd,
  upfrontFeeVnd,
  children,
}: CashflowGapCardProps) {
  if (!nominalVnd && !netDisbursedVnd && !upfrontFeeVnd && !children) return null;
  const hiddenCut =
    nominalVnd && netDisbursedVnd && nominalVnd > netDisbursedVnd
      ? nominalVnd - netDisbursedVnd
      : 0;

  const rowClass = "grid grid-cols-[1fr_auto] items-baseline gap-4 py-2.5";
  const ddClass = "text-right text-sm font-medium tabular-nums";

  return (
    <dl className="divide-y divide-border">
      {nominalVnd ? (
        <div className={rowClass}>
          <dt className="text-sm text-muted-foreground">Ghi trên giấy tờ</dt>
          <dd className={ddClass}>{formatVnd(nominalVnd)}</dd>
        </div>
      ) : null}

      {netDisbursedVnd ? (
        <div className={rowClass}>
          <dt className="text-sm text-muted-foreground">Tiền thực nhận về tay</dt>
          <dd className={ddClass}>{formatVnd(netDisbursedVnd)}</dd>
        </div>
      ) : null}

      {hiddenCut > 0 ? (
        <div className={rowClass}>
          <dt className="text-sm text-muted-foreground">Bị trừ ngay từ đầu</dt>
          <dd className={cn(ddClass, "text-danger")}>-{formatVnd(hiddenCut)}</dd>
        </div>
      ) : upfrontFeeVnd && upfrontFeeVnd > 0 ? (
        <div className={rowClass}>
          <dt className="text-sm text-muted-foreground">Đòi chuyển phí trước</dt>
          <dd className={cn(ddClass, "text-danger")}>{formatVnd(upfrontFeeVnd)}</dd>
        </div>
      ) : (
        <div className={rowClass}>
          <dt className="text-sm text-muted-foreground">Khấu trừ đầu kỳ</dt>
          <dd className={cn(ddClass, "text-safe")}>0 đ (đủ gốc)</dd>
        </div>
      )}

      {children}
    </dl>
  );
}

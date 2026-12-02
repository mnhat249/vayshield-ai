"use client";

import { cn } from "@/lib/utils";
import { formatVnd } from "@/lib/vnd-words";

interface AprComparisonBarsProps {
  realAprPercent: number | null;
  isAdvanceFeeScam?: boolean;
  className?: string;
}

/**
 * Thanh so sánh trực quan lấy cảm hứng từ Tremor BarList:
 * Đối chiếu Trần Luật Dân sự 20%/năm vs Lãi suất thực tế VayShield tính ra.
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
      barClass: "bg-[#157F5C]",
      textClass: "text-[#157F5C]",
    },
    {
      label: "Ngưỡng dấu hiệu hình sự (Điều 201 BLHS)",
      valueLabel: "100% / năm",
      widthPct: Math.max(14, Math.min(100, (criminalThreshold / scaleMax) * 100)),
      barClass: "bg-[#D97706]",
      textClass: "text-[#B45309]",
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
          ? "bg-[#C83E2B]"
          : displayApr > 20
            ? "bg-[#D97706]"
            : "bg-[#0B4F4A]",
      textClass:
        isAdvanceFeeScam || displayApr >= 100
          ? "text-[#C83E2B]"
          : displayApr > 20
            ? "text-[#B45309]"
            : "text-[#0B4F4A]",
    },
  ];

  return (
    <div className={cn("rounded-2xl border border-border bg-[#FAF8F4] p-4 space-y-3", className)}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          So sánh với ngưỡng luật Việt Nam
        </p>
        <span className="text-[11px] font-medium text-muted-foreground">Đơn vị: % / năm</span>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.label} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-foreground">{row.label}</span>
              <span className={cn("tabular-nums-mono font-extrabold shrink-0", row.textClass)}>
                {row.valueLabel}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E9E4DA]">
              <div
                className={cn("h-full rounded-full transition-all duration-500 ease-out", row.barClass)}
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
}

/**
 * Thẻ đối chiếu trực quan số tiền danh nghĩa trên giấy vs số tiền thực tế chảy vào túi.
 */
export function CashflowGapCard({
  nominalVnd,
  netDisbursedVnd,
  upfrontFeeVnd,
}: CashflowGapCardProps) {
  if (!nominalVnd && !netDisbursedVnd && !upfrontFeeVnd) return null;
  const hiddenCut =
    nominalVnd && netDisbursedVnd && nominalVnd > netDisbursedVnd
      ? nominalVnd - netDisbursedVnd
      : 0;

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      {nominalVnd ? (
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-xs font-medium text-muted-foreground">Ghi trên giấy tờ</p>
          <p className="mt-1 tabular-nums-mono text-base font-extrabold text-foreground">
            {formatVnd(nominalVnd)}
          </p>
        </div>
      ) : null}

      {netDisbursedVnd ? (
        <div className="rounded-xl border border-border bg-card p-3">
          <p className="text-xs font-medium text-muted-foreground">Tiền thực nhận về tay</p>
          <p className="mt-1 tabular-nums-mono text-base font-extrabold text-[#0B4F4A]">
            {formatVnd(netDisbursedVnd)}
          </p>
        </div>
      ) : null}

      {hiddenCut > 0 ? (
        <div className="rounded-xl border border-[#F2C3BB] bg-[#FDF2F0] p-3">
          <p className="text-xs font-semibold text-[#C83E2B]">Bị cắt phế ngay đầu</p>
          <p className="mt-1 tabular-nums-mono text-base font-extrabold text-[#C83E2B]">
            -{formatVnd(hiddenCut)}
          </p>
        </div>
      ) : upfrontFeeVnd && upfrontFeeVnd > 0 ? (
        <div className="rounded-xl border border-[#F2C3BB] bg-[#FDF2F0] p-3">
          <p className="text-xs font-semibold text-[#C83E2B]">Đòi chuyển phí trước</p>
          <p className="mt-1 tabular-nums-mono text-base font-extrabold text-[#C83E2B]">
            {formatVnd(upfrontFeeVnd)}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-[#B2E0CE] bg-[#ECF8F3] p-3">
          <p className="text-xs font-semibold text-[#157F5C]">Khấu trừ đầu kỳ</p>
          <p className="mt-1 tabular-nums-mono text-base font-extrabold text-[#157F5C]">
            0 đ (Đủ gốc)
          </p>
        </div>
      )}
    </div>
  );
}

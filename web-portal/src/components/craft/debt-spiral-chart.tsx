"use client";

import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { projectRolloverSpiral } from "@/lib/rollover";
import { formatVnd } from "@/lib/vnd-words";

interface DebtSpiralChartProps {
  principalVnd: number | null | undefined;
  netDisbursedVnd: number | null | undefined;
  totalRepaymentVnd: number | null | undefined;
  tenureDays: number | null | undefined;
}

const CHART_CONFIG = {
  totalBurdenVnd: { label: "Tổng phải gánh", color: "var(--caution)" },
} satisfies ChartConfig;

/** Nhãn gọn trên cột, ví dụ 33.400.000 -> "33,4 tr". Số đầy đủ nằm trong danh sách bên dưới. */
function compactMillions(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "";
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(n / 1_000_000)} tr`;
}

/**
 * Biểu đồ xoáy nợ: nếu không trả nổi gốc và phải gia hạn liên tục, sau 30/60/90 ngày
 * người vay phải gánh tổng bao nhiêu. Dữ liệu được ước tính từ chính các số đã nhập.
 * Màu không là kênh duy nhất (EC-UX07): mỗi cột có nhãn số và danh sách chữ bên dưới.
 */
export function DebtSpiralChart({
  principalVnd,
  netDisbursedVnd,
  totalRepaymentVnd,
  tenureDays,
}: DebtSpiralChartProps) {
  const spiral = projectRolloverSpiral({ principalVnd, netDisbursedVnd, totalRepaymentVnd, tenureDays });

  if (!spiral) {
    const hasAllNumbers =
      (principalVnd ?? netDisbursedVnd ?? 0) > 0 && (totalRepaymentVnd ?? 0) > 0 && (tenureDays ?? 0) > 0;
    if (hasAllNumbers) {
      return (
        <p className="text-sm text-muted-foreground">
          Tổng phải trả không vượt số tiền vay ghi trên hợp đồng, nên chưa có phí gia hạn để ước tính.
        </p>
      );
    }
    return (
      <p className="text-sm text-muted-foreground">
        Cần đủ 3 số để vẽ biểu đồ: số tiền vay, số tiền thực nhận và tổng phải trả cùng số ngày vay.
        Bạn nhập ở ô &ldquo;Sửa nhanh 3 ô&rdquo; phía dưới.
      </p>
    );
  }

  const data = spiral.projections.map((p) => ({
    name: `${p.horizonDays} ngày`,
    totalBurdenVnd: p.totalBurdenVnd,
  }));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Ước tính nếu gia hạn: mỗi {spiral.extensionPeriodDays} ngày bạn phải đóng thêm{" "}
        {formatVnd(spiral.extensionFeeVnd)} mà gốc vẫn còn nguyên.
      </p>

      <ChartContainer config={CHART_CONFIG} className="h-48 w-full">
        <BarChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} />
          <YAxis hide domain={[0, "dataMax"]} />
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          <Bar dataKey="totalBurdenVnd" fill="var(--color-totalBurdenVnd)" radius={4}>
            <LabelList
              dataKey="totalBurdenVnd"
              position="top"
              formatter={compactMillions}
              className="fill-foreground"
              fontSize={12}
            />
          </Bar>
        </BarChart>
      </ChartContainer>

      <ul data-testid="debt-spiral-list" className="divide-y divide-border text-sm">
        {spiral.projections.map((p) => (
          <li key={p.horizonDays} className="flex items-baseline justify-between gap-3 py-2">
            <span className="text-muted-foreground">
              {p.horizonDays} ngày · {p.extensions} lần gia hạn
            </span>
            <span className="font-medium tabular-nums text-foreground">
              {formatVnd(p.totalBurdenVnd)}
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                (gốc {formatVnd(p.outstandingPrincipalVnd)} + phí {formatVnd(p.cumulativeFeesVnd)})
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

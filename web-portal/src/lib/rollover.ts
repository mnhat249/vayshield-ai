/**
 * Mô phỏng "xoáy nợ gia hạn" 30-60-90 ngày — hàm thuần, khớp từng đồng với backend
 * `app/finance/livelihood.py::rollover_spiral` (chế độ PAY_FEE):
 *   extensions = ceil(horizon / period)
 *   cumulative_fees = extensions * extension_fee
 *   outstanding_principal = principal (gốc giữ nguyên)
 *   total_burden = principal + cumulative_fees
 *
 * Từ số liệu web có sẵn: gốc = số tiền ghi trên hợp đồng (thiếu thì lấy tiền thực nhận),
 * phí mỗi lần gia hạn = tổng phải trả - gốc, kỳ = số ngày vay. Khoản khấu trừ đầu kỳ (gốc - thực nhận)
 * đã nằm trong gốc phải trả nên KHÔNG cộng lặp vào phí mỗi kỳ. Bất biến: mốc = số ngày vay ⇒
 * tổng gánh nợ = tổng phải trả. Tiền là số nguyên đồng.
 */
export const ROLLOVER_HORIZONS_DAYS = [30, 60, 90] as const;

export interface RolloverInput {
  principalVnd: number | null | undefined;
  netDisbursedVnd: number | null | undefined;
  totalRepaymentVnd: number | null | undefined;
  tenureDays: number | null | undefined;
}

export interface RolloverProjection {
  horizonDays: number;
  extensions: number;
  cumulativeFeesVnd: number;
  outstandingPrincipalVnd: number;
  totalBurdenVnd: number;
}

export interface RolloverSpiral {
  extensionFeeVnd: number;
  extensionPeriodDays: number;
  projections: RolloverProjection[];
}

function isPositiveInt(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

/** Trả null khi thiếu số (không bịa) hoặc không có phí gia hạn để mô phỏng. */
export function projectRolloverSpiral(input: RolloverInput): RolloverSpiral | null {
  const { principalVnd, netDisbursedVnd, totalRepaymentVnd, tenureDays } = input;
  if (!isPositiveInt(totalRepaymentVnd) || !isPositiveInt(tenureDays)) return null;
  const net = isPositiveInt(netDisbursedVnd) ? netDisbursedVnd : null;
  const nominal = isPositiveInt(principalVnd) ? principalVnd : null;
  const base = nominal ?? net;
  if (base === null) return null;
  const principal = Math.round(base);
  if (principal <= 0) return null;

  const fee = Math.round(totalRepaymentVnd) - principal;
  if (fee <= 0) return null;

  const period = Math.round(tenureDays);
  if (period <= 0) return null;

  const projections = ROLLOVER_HORIZONS_DAYS.map((horizonDays) => {
    const extensions = Math.ceil(horizonDays / period);
    const cumulativeFeesVnd = extensions * fee;
    return {
      horizonDays,
      extensions,
      cumulativeFeesVnd,
      outstandingPrincipalVnd: principal,
      totalBurdenVnd: principal + cumulativeFeesVnd,
    };
  });
  return { extensionFeeVnd: fee, extensionPeriodDays: period, projections };
}

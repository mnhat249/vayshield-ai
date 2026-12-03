import type { VerdictSummary } from "@/lib/sse-types";

/**
 * Backend (`app/verdict/matrix.py::pct()`) đã trả apr_vn_365 / apr_min_bound / apr_max_bound /
 * ear_xirr theo đơn vị %/năm (14,115 nghĩa là 14,115%/năm). Web KHÔNG nhân thêm 100.
 * Ngưỡng so sánh (20%/năm Điều 468 BLDS, 100%/năm Điều 201 BLHS) cùng đơn vị này.
 */

/** Làm tròn 1 chữ số cho hiển thị; null khi không có APR hoặc thuộc nhánh lãi vô cực. */
export function aprPercentFromVerdict(
  verdict: Pick<VerdictSummary, "apr_vn_365" | "kernel_signal" | "verdict_code">
): number | null {
  const raw = verdict.apr_vn_365;
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  return Number(raw.toFixed(1));
}

/** "14,1%" / "1.724,7%"; chuỗi rỗng khi không có số. */
export function formatAprPercent(percentPerYear: number | null | undefined): string {
  if (percentPerYear === null || percentPerYear === undefined || !Number.isFinite(percentPerYear)) {
    return "";
  }
  const text = new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(percentPerYear);
  return `${text}%`;
}

/**
 * Quyết định chuyển hướng của trang chủ `/` (EC-UX19).
 * - `?tab=shield` → /shield (link cũ)
 * - `?sandbox=1` hoặc `?vip=<mã>` (link giám khảo trên A4) → /demo, TRỪ khi trang được nhúng làm pane "Người đi vay"
 *   của /sandbox-split (`?embed=borrower`), khi đó giữ nguyên app người vay.
 */
export const BORROWER_EMBED_PARAM = "embed";
export const BORROWER_EMBED_VALUE = "borrower";
export const BORROWER_EMBED_SRC = "/?embed=borrower&sandbox=1";

export function resolveHomeRedirect(params: { get(name: string): string | null }): string | null {
  if (params.get("tab") === "shield") return "/shield";
  if (params.get(BORROWER_EMBED_PARAM) === BORROWER_EMBED_VALUE) return null;
  if (params.get("sandbox") === "1") return "/demo";
  if (params.get("vip")) return "/demo";
  return null;
}

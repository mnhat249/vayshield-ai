/**
 * Mã VIP giám khảo (`?vip=<mã>` trên tờ A4) → làn Sandbox `JUDGE_VIP`.
 *
 * - Đọc từ query `vip` MỘT lần, rồi xoá khỏi thanh địa chỉ (giống `#judge=` ở Ops Studio)
 *   để mã không nằm lại trong lịch sử/ảnh chụp màn hình/Referer.
 * - Chỉ giữ trong bộ nhớ + sessionStorage của tab (mất khi đóng tab), không vào localStorage.
 * - Gửi cho `POST /api/v1/sandbox/sessions` qua trường `vip_code` (contracts/openapi.yaml,
 *   maxLength 64). Backend tự quyết tier; mã sai chỉ rơi về `PUBLIC`.
 */
export const VIP_QUERY_PARAM = "vip";
export const VIP_SESSION_KEY = "vayshield-sandbox-vip";
export const VIP_CODE_MAX_LENGTH = 64;

let memoryCode: string | null = null;

function normalize(raw: string | null | undefined): string | null {
  const code = raw?.trim() ?? "";
  if (!code || code.length > VIP_CODE_MAX_LENGTH) return null;
  return code;
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Đọc `?vip=` từ URL hiện tại (nếu có), lưu lại và xoá tham số khỏi thanh địa chỉ.
 * Gọi nhiều lần vô hại. Trả về mã đang giữ (mới đọc hoặc đã có từ trước).
 */
export function captureVipCodeFromUrl(): string | null {
  if (typeof window === "undefined") return memoryCode;
  const url = new URL(window.location.href);
  if (url.searchParams.has(VIP_QUERY_PARAM)) {
    const code = normalize(url.searchParams.get(VIP_QUERY_PARAM));
    url.searchParams.delete(VIP_QUERY_PARAM);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    if (code) {
      memoryCode = code;
      safeSessionStorage()?.setItem(VIP_SESSION_KEY, code);
    }
  }
  return getVipCode();
}

/** Mã VIP đang giữ trong tab này, hoặc `null` (→ tier PUBLIC). */
export function getVipCode(): string | null {
  if (memoryCode) return memoryCode;
  const stored = normalize(safeSessionStorage()?.getItem(VIP_SESSION_KEY));
  if (stored) memoryCode = stored;
  return stored;
}

/** Quên mã VIP (dùng trong test hoặc khi người dùng xoá dữ liệu). */
export function clearVipCode(): void {
  memoryCode = null;
  safeSessionStorage()?.removeItem(VIP_SESSION_KEY);
}

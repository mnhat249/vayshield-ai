import type { components } from "@/lib/api-types";

export type WebPushSubscription = components["schemas"]["WebPushSubscription"];

export type PushSupport = "supported" | "unsupported" | "ios-needs-install" | "no-vapid-key";
export type PushPermissionState = "granted" | "denied" | "default" | "unavailable";

interface PushSubscriptionLike {
  options?: { applicationServerKey?: ArrayBuffer | null };
  unsubscribe?(): Promise<boolean>;
  toJSON(): unknown;
}

interface PushManagerLike {
  getSubscription(): Promise<PushSubscriptionLike | null>;
  subscribe(opts: {
    userVisibleOnly: boolean;
    applicationServerKey: BufferSource;
  }): Promise<PushSubscriptionLike>;
}

/** Phần môi trường trình duyệt cần cho push — truyền giả khi test. */
export interface PushEnv {
  vapidPublicKey: string | undefined;
  userAgent: string;
  maxTouchPoints: number;
  isStandalone: boolean;
  hasPushManager: boolean;
  serviceWorker: {
    register(url: string, opts?: { scope?: string }): Promise<unknown>;
    ready: Promise<{ pushManager: PushManagerLike }>;
  } | null;
  notification: {
    permission: NotificationPermission;
    requestPermission(): Promise<NotificationPermission>;
  } | null;
}

/**
 * Nhân bản từ backend/app/services/realtime/senders.py (ALLOWED_PUSH_HOST_SUFFIXES).
 * Backend trả 422 và tăng fail_attempts nếu endpoint ngoài danh sách -> kiểm trước khi gửi.
 */
export const PUSH_ALLOWED_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.apple.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.api.chrome.google.com",
] as const;

export function isAllowedPushEndpoint(endpoint: string): boolean {
  // Chỉ ASCII in được, không backslash: tránh khác biệt phân tích URL giữa trình duyệt và backend.
  if (/[^\x21-\x7e]/.test(endpoint) || endpoint.includes("\\") || endpoint.includes("%")) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:" || u.port !== "" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    return PUSH_ALLOWED_HOST_SUFFIXES.some((x) => host === x || host.endsWith("." + x));
  } catch {
    return false;
  }
}

export const GUARDIAN_PATH = "/guardian";

/** Chỉ cho phép đường dẫn tương đối cùng origin; còn lại về /guardian. */
export function safeOpenPath(path: unknown, origin: string = "https://app.invalid"): string {
  if (typeof path !== "string" || path.length === 0) return GUARDIAN_PATH;
  if (/[\u0000-\u001f\u007f]/.test(path) || path !== path.trim()) return GUARDIAN_PATH;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return GUARDIAN_PATH;
  }
  try {
    const resolved = new URL(path, origin);
    if (resolved.origin !== origin || resolved.pathname.startsWith("//")) return GUARDIAN_PATH;
  } catch {
    return GUARDIAN_PATH;
  }
  return path;
}

export function getBrowserPushEnv(): PushEnv | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return null;
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone =
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    nav.standalone === true;
  return {
    vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    userAgent: nav.userAgent,
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    isStandalone: standalone,
    hasPushManager: "PushManager" in window,
    serviceWorker: "serviceWorker" in nav ? nav.serviceWorker : null,
    notification: "Notification" in window ? window.Notification : null,
  };
}

function isIos(env: PushEnv): boolean {
  if (/iPhone|iPad|iPod/i.test(env.userAgent)) return true;
  // iPadOS giả danh Macintosh nhưng có màn hình cảm ứng.
  return /Macintosh/i.test(env.userAgent) && env.maxTouchPoints > 1;
}

export function getPushSupport(env: PushEnv): PushSupport {
  if (!env.vapidPublicKey) return "no-vapid-key";
  if (isIos(env) && !env.isStandalone) return "ios-needs-install";
  if (!env.serviceWorker || !env.hasPushManager || !env.notification) return "unsupported";
  return "supported";
}

export function getPermissionState(env: PushEnv): PushPermissionState {
  return env.notification ? env.notification.permission : "unavailable";
}

export function urlBase64ToUint8Array(key: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (key.length % 4)) % 4);
  const base64 = (key + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/** Theo dõi quyền thông báo đổi ngoài trang; trả hàm huỷ. */
export function watchNotificationPermission(onChange: () => void): () => void {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) return () => {};
  let status: PermissionStatus | null = null;
  let cancelled = false;
  navigator.permissions
    .query({ name: "notifications" })
    .then((st) => {
      if (cancelled) return;
      status = st;
      st.onchange = onChange;
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    if (status) status.onchange = null;
  };
}

/** Đăng ký service worker; không ném lỗi. */
export async function registerServiceWorker(env: PushEnv): Promise<boolean> {
  if (!env.serviceWorker) return false;
  try {
    await env.serviceWorker.register("/sw.js", { scope: "/" });
    return true;
  } catch {
    return false;
  }
}

function toContractShape(raw: unknown): WebPushSubscription | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as { endpoint?: unknown; keys?: unknown };
  const k = r.keys as { p256dh?: unknown; auth?: unknown } | undefined;
  if (typeof r.endpoint !== "string" || !k) return null;
  if (typeof k.p256dh !== "string" || typeof k.auth !== "string") return null;
  if (!r.endpoint.startsWith("https://") || !isAllowedPushEndpoint(r.endpoint)) return null;
  if (r.endpoint.length < 10 || r.endpoint.length > 1000) return null;
  if (k.p256dh.length < 10 || k.p256dh.length > 200) return null;
  if (k.auth.length < 8 || k.auth.length > 100) return null;
  return { endpoint: r.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

export const PUSH_SUBSCRIBE_TIMEOUT_MS = 8_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      }
    );
  });
}

const TIMED_OUT = Symbol("timed-out");

function raceTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return withTimeout(
    p.then((v) => ({ v })),
    ms
  ).then((r) => (r === null ? TIMED_OUT : r.v));
}

export type SubscriptionCheck = "valid" | "invalid" | "unknown";

/**
 * Đối chiếu subscription hiện có với key VAPID hiện tại (không tạo mới, không xin quyền).
 * invalid = không có hoặc sai key; unknown = timeout/lỗi (không được coi là mất).
 */
export async function hasValidSubscription(env: PushEnv, timeoutMs = 3_000): Promise<SubscriptionCheck> {
  const sw = env.serviceWorker;
  const vapid = env.vapidPublicKey;
  if (!sw || !vapid || getPushSupport(env) !== "supported") return "unknown";
  try {
    const found = await raceTimeout(
      sw.ready.then((r) => r.pushManager.getSubscription()),
      timeoutMs
    );
    if (found === TIMED_OUT) return "unknown";
    if (!found) return "invalid";
    return sameKey(found.options?.applicationServerKey, urlBase64ToUint8Array(vapid))
      ? "valid"
      : "invalid";
  } catch {
    return "unknown";
  }
}

/** Huỷ đăng ký push trên trình duyệt này (khi Thoát). Nuốt lỗi, có timeout ngắn. */
export async function unsubscribePush(env: PushEnv, timeoutMs = 3_000): Promise<void> {
  const sw = env.serviceWorker;
  if (!sw) return;
  try {
    await raceTimeout(
      sw.ready.then(async (r) => {
        const sub = await r.pushManager.getSubscription();
        await sub?.unsubscribe?.();
      }),
      timeoutMs
    );
  } catch {
    // bỏ qua: Thoát vẫn phải thành công
  }
}

/**
 * Hai pha. (1) Xin quyền: KHÔNG timeout và là lệnh await đầu tiên (giữ user activation, người dùng
 * có thể đọc hộp thoại lâu). (2) register/ready/subscribe: giới hạn 8 giây.
 * Trả null (không ném) khi không thể; không log endpoint/keys.
 */
export async function subscribeForPush(env: PushEnv): Promise<WebPushSubscription | null> {
  if (getPushSupport(env) !== "supported") return null;
  const notification = env.notification;
  const sw = env.serviceWorker;
  const vapid = env.vapidPublicKey;
  if (!notification || !sw || !vapid) return null;
  try {
    const permission =
      notification.permission === "default"
        ? await notification.requestPermission()
        : notification.permission;
    if (permission !== "granted") return null;
    return await withTimeout(createSubscription(sw, vapid), PUSH_SUBSCRIBE_TIMEOUT_MS);
  } catch {
    return null;
  }
}

async function createSubscription(
  sw: NonNullable<PushEnv["serviceWorker"]>,
  vapid: string
): Promise<WebPushSubscription | null> {
  await sw.register("/sw.js", { scope: "/" });
  const registration = await sw.ready;
  const existing = await registration.pushManager.getSubscription();
  const wanted = urlBase64ToUint8Array(vapid);
  let reusable = existing;
  if (existing && !sameKey(existing.options?.applicationServerKey, wanted)) {
    // Subscription gắn key VAPID khác -> push chết lặng lẽ; huỷ và tạo mới.
    await existing.unsubscribe?.();
    reusable = null;
  }
  const subscription =
    reusable ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: wanted,
    }));
  return toContractShape(subscription.toJSON());
}

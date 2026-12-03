import type { components } from "@/lib/api-types";

export type WebPushSubscription = components["schemas"]["WebPushSubscription"];

export type PushSupport = "supported" | "unsupported" | "ios-needs-install" | "no-vapid-key";
export type PushPermissionState = "granted" | "denied" | "default" | "unavailable";

interface PushManagerLike {
  getSubscription(): Promise<{ toJSON(): unknown } | null>;
  subscribe(opts: {
    userVisibleOnly: boolean;
    applicationServerKey: BufferSource;
  }): Promise<{ toJSON(): unknown }>;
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

export const GUARDIAN_PATH = "/guardian";

/** Chỉ cho phép đường dẫn tương đối cùng origin; còn lại về /guardian. */
export function safeOpenPath(path: unknown, origin: string = "https://app.invalid"): string {
  if (typeof path !== "string" || path.length === 0) return GUARDIAN_PATH;
  if (/[\u0000-\u001f\u007f]/.test(path) || path !== path.trim()) return GUARDIAN_PATH;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return GUARDIAN_PATH;
  }
  try {
    if (new URL(path, origin).origin !== origin) return GUARDIAN_PATH;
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
  if (isIos(env) && !env.isStandalone) return "ios-needs-install";
  if (!env.serviceWorker || !env.hasPushManager || !env.notification) return "unsupported";
  if (!env.vapidPublicKey) return "no-vapid-key";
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
  if (!r.endpoint.startsWith("https://")) return null;
  if (r.endpoint.length < 10 || r.endpoint.length > 1000) return null;
  if (k.p256dh.length < 10 || k.p256dh.length > 200) return null;
  if (k.auth.length < 8 || k.auth.length > 100) return null;
  return { endpoint: r.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
}

/**
 * Xin quyền (gọi sau hành động người dùng) và đăng ký push.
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
    await sw.register("/sw.js", { scope: "/" });
    const registration = await sw.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      }));
    return toContractShape(subscription.toJSON());
  } catch {
    return null;
  }
}

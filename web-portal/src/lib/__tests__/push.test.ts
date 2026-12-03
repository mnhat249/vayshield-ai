import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  getPushSupport,
  safeOpenPath,
  subscribeForPush,
  urlBase64ToUint8Array,
  type PushEnv,
} from "@/lib/push";

const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

function makeEnv(over: Partial<PushEnv> & { perm?: NotificationPermission; sub?: unknown } = {}) {
  const { perm, sub, ...rest } = over;
  const toJSON = () => ({
    endpoint: "https://push.example.com/send/abc123456",
    keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" },
  });
  const subscription = sub ?? { toJSON };
  const subscribe = vi.fn(async () => subscription);
  const getSubscription = vi.fn(async (): Promise<unknown> => null);
  const requestPermission = vi.fn(async () => perm ?? "granted");
  const env = {
    vapidPublicKey: KEY,
    userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120",
    maxTouchPoints: 0,
    isStandalone: false,
    serviceWorker: {
      register: vi.fn(async () => ({})),
      ready: Promise.resolve({ pushManager: { getSubscription, subscribe } }),
    },
    hasPushManager: true,
    notification: { permission: "default", requestPermission },
    ...rest,
  } as unknown as PushEnv;
  return { env, subscribe, getSubscription, requestPermission };
}

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Safari/604.1";

describe("getPushSupport", () => {
  it("EC-UX15: iOS Safari không standalone -> ios-needs-install, không xin quyền", async () => {
    const { env, requestPermission, subscribe } = makeEnv({ userAgent: IOS });
    expect(getPushSupport(env)).toBe("ios-needs-install");
    expect(await subscribeForPush(env)).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("EC-UX15: iPadOS (UA Macintosh + touch) cũng cần cài", () => {
    const { env } = makeEnv({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)", maxTouchPoints: 5 });
    expect(getPushSupport(env)).toBe("ios-needs-install");
  });
  it("iOS đã standalone -> supported", () => {
    const { env } = makeEnv({ userAgent: IOS, isStandalone: true });
    expect(getPushSupport(env)).toBe("supported");
  });
  it("thiếu NEXT_PUBLIC_VAPID_PUBLIC_KEY -> no-vapid-key, không gọi subscribe", async () => {
    const { env, subscribe } = makeEnv({ vapidPublicKey: "" });
    expect(getPushSupport(env)).toBe("no-vapid-key");
    expect(await subscribeForPush(env)).toBeNull();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("không có PushManager -> unsupported", () => {
    const { env } = makeEnv({ hasPushManager: false });
    expect(getPushSupport(env)).toBe("unsupported");
  });
});

describe("subscribeForPush", () => {
  it("S2-EC44: subscribe thành công -> đúng shape contract WebPushSubscription", async () => {
    const { env } = makeEnv();
    const sub = await subscribeForPush(env);
    expect(sub).toEqual({
      endpoint: "https://push.example.com/send/abc123456",
      keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" },
    });
  });
  it("tái dùng subscription sẵn có, không subscribe mới", async () => {
    const existing = {
      toJSON: () => ({
        endpoint: "https://push.example.com/old-endpoint",
        keys: { p256dh: "p256dh-old-key", auth: "auth-old-1" },
      }),
    };
    const { env, subscribe, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce(existing);
    const sub = await subscribeForPush(env);
    expect(sub?.endpoint).toContain("old-endpoint");
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("từ chối quyền -> null, không subscribe", async () => {
    const { env, subscribe } = makeEnv({ perm: "denied" });
    expect(await subscribeForPush(env)).toBeNull();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("subscribe ném lỗi -> null", async () => {
    const { env, subscribe } = makeEnv();
    subscribe.mockRejectedValueOnce(new Error("boom"));
    expect(await subscribeForPush(env)).toBeNull();
  });
  it("endpoint không phải https -> null", async () => {
    const { env } = makeEnv({
      sub: {
        toJSON: () => ({
          endpoint: "http://x.example.com/aaaa",
          keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" },
        }),
      },
    });
    expect(await subscribeForPush(env)).toBeNull();
  });
  it("keys thiếu -> null", async () => {
    const { env } = makeEnv({ sub: { toJSON: () => ({ endpoint: "https://a.example.com/aaaa" }) } });
    expect(await subscribeForPush(env)).toBeNull();
  });
  it("không log endpoint/keys", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {})
    );
    const { env } = makeEnv();
    await subscribeForPush(env);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
    spies.forEach((s) => s.mockRestore());
  });
});

describe("urlBase64ToUint8Array", () => {
  it("giải mã base64url VAPID thành 65 byte", () => {
    const out = urlBase64ToUint8Array(KEY);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(out.length).toBe(65);
    expect(out[0]).toBe(4);
  });
});

describe("safeOpenPath", () => {
  it.each(["https://evil.example", "//evil.example", "/\\evil", "javascript:alert(1)", "", null, undefined, 5])(
    "open redirect: %s -> /guardian",
    (v) => {
      expect(safeOpenPath(v)).toBe("/guardian");
    }
  );
  it("giữ đường dẫn tương đối hợp lệ", () => {
    const p = "/guardian?esc=3f2b8c1e-1111-4222-8333-444455556666";
    expect(safeOpenPath(p)).toBe(p);
  });
  it("sw.js dùng cùng luật", () => {
    const sw = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
    expect(sw).toContain("function safeOpenPath");
    expect(sw).toContain('startsWith("/")');
    expect(sw).toContain('startsWith("//")');
    expect(sw).toContain('includes("\\\\")');
    expect(sw).toMatch(/safeOpenPath\(/);
  });
});

describe("Zero-Amount", () => {
  it("chuỗi do push.ts dựng không chứa số tiền / đ / VND", () => {
    const src = readFileSync(path.resolve(__dirname, "../push.ts"), "utf8");
    const strings = src.match(/"[^"\n]*"/g) ?? [];
    for (const s of strings) {
      expect(s).not.toMatch(/\d[\d.,]*\s*(đ|VND|vnđ)/i);
      expect(s).not.toMatch(/VND/);
    }
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  isAllowedPushEndpoint,
  PUSH_ALLOWED_HOST_SUFFIXES,
  getPushSupport,
  hasValidSubscription,
  unsubscribePush,
  safeOpenPath,
  subscribeForPush,
  urlBase64ToUint8Array,
  type PushEnv,
} from "@/lib/push";

const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

function makeEnv(over: Partial<PushEnv> & { perm?: NotificationPermission; sub?: unknown } = {}) {
  const { perm, sub, ...rest } = over;
  const toJSON = () => ({
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123456",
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
  it("EC-UX05: iOS Safari không standalone -> ios-needs-install, không xin quyền", async () => {
    const { env, requestPermission, subscribe } = makeEnv({ userAgent: IOS });
    expect(getPushSupport(env)).toBe("ios-needs-install");
    expect(await subscribeForPush(env)).toBeNull();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("EC-UX05: iPadOS (UA Macintosh + touch) cũng cần cài", () => {
    const { env } = makeEnv({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X)", maxTouchPoints: 5 });
    expect(getPushSupport(env)).toBe("ios-needs-install");
  });
  it("no-vapid-key được kiểm trước iOS", () => {
    const { env } = makeEnv({ userAgent: IOS, vapidPublicKey: undefined });
    expect(getPushSupport(env)).toBe("no-vapid-key");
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
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123456",
      keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" },
    });
  });
  it("tái dùng subscription sẵn có, không subscribe mới", async () => {
    const existing = {
      options: { applicationServerKey: urlBase64ToUint8Array(KEY).buffer },
      unsubscribe: vi.fn(async () => true),
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/old-endpoint",
        keys: { p256dh: "p256dh-old-key", auth: "auth-old-1" },
      }),
    };
    const { env, subscribe, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce(existing);
    const sub = await subscribeForPush(env);
    expect(sub?.endpoint).toContain("old-endpoint");
    expect(subscribe).not.toHaveBeenCalled();
  });
  it("VAPID key đổi: subscription cũ khác key -> unsubscribe rồi subscribe mới", async () => {
    const other = urlBase64ToUint8Array(KEY);
    other[1] = other[1] ^ 0xff;
    const old = {
      options: { applicationServerKey: other.buffer },
      unsubscribe: vi.fn(async () => true),
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/old-endpoint", keys: { p256dh: "p256dh-old-key", auth: "auth-old-1" } }),
    };
    const { env, subscribe, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce(old);
    const sub = await subscribeForPush(env);
    expect(old.unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(sub?.endpoint).toContain("abc123456");
  });
  it("subscription cũ không có options.applicationServerKey -> tạo mới", async () => {
    const old = { unsubscribe: vi.fn(async () => true), toJSON: () => ({}) };
    const { env, subscribe, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce(old);
    await subscribeForPush(env);
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalled();
  });
  it("endpoint ngoài allowlist backend -> null", async () => {
    const { env } = makeEnv({
      sub: { toJSON: () => ({ endpoint: "https://push.example.com/send/abc123456", keys: { p256dh: "p256dh-key-value", auth: "auth-secret-1" } }) },
    });
    expect(await subscribeForPush(env)).toBeNull();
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
    const { env } = makeEnv({ sub: { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/aaaa" }) } });
    expect(await subscribeForPush(env)).toBeNull();
  });
  it.each([
    ["endpoint 9", "https://a", "p256dh-key-value", "auth-secret-1"],
    ["endpoint 1001", "https://fcm.googleapis.com/" + "a".repeat(975), "p256dh-key-value", "auth-secret-1"],
    ["p256dh 9", "https://fcm.googleapis.com/aaaa", "a".repeat(9), "auth-secret-1"],
    ["p256dh 201", "https://fcm.googleapis.com/aaaa", "a".repeat(201), "auth-secret-1"],
    ["auth 7", "https://fcm.googleapis.com/aaaa", "p256dh-key-value", "a".repeat(7)],
    ["auth 101", "https://fcm.googleapis.com/aaaa", "p256dh-key-value", "a".repeat(101)],
  ])("biên độ dài contract: %s -> null", async (_n, endpoint, p256dh, auth) => {
    const { env } = makeEnv({ sub: { toJSON: () => ({ endpoint, keys: { p256dh, auth } }) } });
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

describe("allowlist push host", () => {
  it("khớp 5 hậu tố trong backend senders.py", () => {
    const py = readFileSync(path.resolve(__dirname, "../../../../backend/app/services/realtime/senders.py"), "utf8");
    const block = py.match(/ALLOWED_PUSH_HOST_SUFFIXES[^=]*=\s*\(([\s\S]*?)\)/)?.[1] ?? "";
    const fromPy = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect([...PUSH_ALLOWED_HOST_SUFFIXES].sort()).toEqual(fromPy.sort());
    expect(fromPy.length).toBe(5);
  });
  it("kiểm host đúng hoặc subdomain, không khớp đuôi giả", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://evilfcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
  });
});

describe("isAllowedPushEndpoint khớp backend (port/userinfo/dấu chấm/ký tự lạ)", () => {
  it.each([
    "https://fcm.googleapis.com:8443/x",
    "https://user@fcm.googleapis.com/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com./x",
    "https://fcm.googleapis.com\\@evil.com/x",
    "https://fcm.googleapis.com\uff0eevil.com/x",
    "https://ｆｃｍ.googleapis.com/x",
    "https://fcm.googleapis.com/%2e%2e/x",
    "https://fcm%2egoogleapis.com/x",
  ])("từ chối %s", (u) => {
    expect(isAllowedPushEndpoint(u)).toBe(false);
  });
  it("chấp nhận cổng 443 mặc định", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com:443/x")).toBe(true);
  });
});

describe("hai pha: xin quyền không timeout, subscribe có timeout 8s", () => {
  it("requestPermission trả lời sau 20s -> vẫn có subscription", async () => {
    vi.useFakeTimers();
    try {
      const { env, requestPermission } = makeEnv();
      requestPermission.mockImplementation(
        () => new Promise<NotificationPermission>((r) => setTimeout(() => r("granted"), 20_000))
      );
      const p = subscribeForPush(env);
      await vi.advanceTimersByTimeAsync(20_100);
      expect((await p)?.endpoint).toContain("abc123456");
    } finally {
      vi.useRealTimers();
    }
  });
  it("requestPermission được gọi đồng bộ (giữ user activation)", () => {
    const { env, requestPermission } = makeEnv();
    void subscribeForPush(env);
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });
  it("subscribe treo quá 8s -> null", async () => {
    vi.useFakeTimers();
    try {
      const { env, subscribe } = makeEnv();
      subscribe.mockImplementation(() => new Promise(() => {}));
      const p = subscribeForPush(env);
      await vi.advanceTimersByTimeAsync(8_100);
      expect(await p).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("hasValidSubscription (valid | invalid | unknown)", () => {
  const good = () => ({ options: { applicationServerKey: urlBase64ToUint8Array(KEY).buffer }, toJSON: () => ({}) });
  it("có subscription đúng key -> valid", async () => {
    const { env, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce(good());
    expect(await hasValidSubscription(env)).toBe("valid");
  });
  it("không có subscription -> invalid", async () => {
    const { env } = makeEnv();
    expect(await hasValidSubscription(env)).toBe("invalid");
  });
  it("sai key -> invalid", async () => {
    const { env, getSubscription } = makeEnv();
    const bad = urlBase64ToUint8Array(KEY);
    bad[2] ^= 0xff;
    getSubscription.mockResolvedValueOnce({ options: { applicationServerKey: bad.buffer }, toJSON: () => ({}) });
    expect(await hasValidSubscription(env)).toBe("invalid");
  });
  it("getSubscription ném lỗi -> unknown", async () => {
    const { env, getSubscription } = makeEnv();
    getSubscription.mockRejectedValueOnce(new Error("x"));
    expect(await hasValidSubscription(env)).toBe("unknown");
  });
  it("treo quá timeout -> unknown", async () => {
    vi.useFakeTimers();
    try {
      const { env, getSubscription } = makeEnv();
      getSubscription.mockImplementationOnce(() => new Promise(() => {}));
      const p = hasValidSubscription(env, 3000);
      await vi.advanceTimersByTimeAsync(3100);
      expect(await p).toBe("unknown");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("unsubscribePush", () => {
  it("gọi unsubscribe trên subscription hiện có", async () => {
    const { env, getSubscription } = makeEnv();
    const unsubscribe = vi.fn(async () => true);
    getSubscription.mockResolvedValueOnce({ unsubscribe, toJSON: () => ({}) });
    await unsubscribePush(env);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
  it("unsubscribe ném lỗi -> nuốt lỗi", async () => {
    const { env, getSubscription } = makeEnv();
    getSubscription.mockResolvedValueOnce({ unsubscribe: async () => { throw new Error("x"); }, toJSON: () => ({}) });
    await expect(unsubscribePush(env)).resolves.toBeUndefined();
  });
  it("treo quá timeout -> vẫn trả về", async () => {
    vi.useFakeTimers();
    try {
      const { env, getSubscription } = makeEnv();
      getSubscription.mockImplementationOnce(() => new Promise(() => {}));
      const p = unsubscribePush(env, 3000);
      await vi.advanceTimersByTimeAsync(3100);
      await expect(p).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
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
  it.each(["/\t/evil.example", "/\n/evil.example", "/\r/evil.example", "/\u0000/evil", "/\u007f/evil", " /guardian", "/guardian "])(
    "open redirect qua ký tự điều khiển/khoảng trắng %j -> /guardian",
    (v) => {
      expect(safeOpenPath(v)).toBe("/guardian");
    }
  );
  it("/%2F%2Fevil.example vẫn cùng origin nên được giữ", () => {
    const p = "/%2F%2Fevil.example";
    expect(safeOpenPath(p)).toBe(p);
    expect(new URL(p, "https://app.example").origin).toBe("https://app.example");
  });
  it("pathname sau resolve bắt đầu // -> /guardian", () => {
    expect(safeOpenPath("/.//evil.example")).toBe("/guardian");
  });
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
    expect(sw).toContain("\\u0000-\\u001f\\u007f");
    expect(sw).toContain(".origin !== origin");
    expect(sw).toContain('.pathname.startsWith("//")');
  });
  it("vm: không có cửa sổ cùng origin -> openWindow nhận URL cùng origin", async () => {
    const vm = await import("node:vm");
    const sw = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
    const origin = "https://app.example";
    const handlers: Record<string, (e: unknown) => void> = {};
    const opened: string[] = [];
    const self = {
      location: { origin },
      addEventListener: (n: string, h: (e: unknown) => void) => { handlers[n] = h; },
      clients: { matchAll: async () => [], openWindow: async (u: string) => { opened.push(u); }, claim: async () => {} },
      registration: { showNotification: async () => {} },
      skipWaiting: () => {},
    };
    vm.runInNewContext(sw, { self, URL });
    for (const open_path of ["https://evil.example", "/\t/evil.example", "/guardian?esc=2"]) {
      let p: Promise<unknown> = Promise.resolve();
      handlers.notificationclick({ notification: { close() {}, data: { open_path } }, waitUntil: (x: Promise<unknown>) => { p = x; } });
      await p;
    }
    expect(opened).toEqual([origin + "/guardian", origin + "/guardian", origin + "/guardian?esc=2"]);
  });
  it("chạy THẬT sw.js trong vm: notificationclick với open_path độc chỉ mở URL cùng origin", async () => {
    const vm = await import("node:vm");
    const sw = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
    const origin = "https://app.example";
    const handlers: Record<string, (e: unknown) => void> = {};
    const opened: string[] = [];
    const navigated: string[] = [];
    const self = {
      location: { origin },
      addEventListener: (n: string, h: (e: unknown) => void) => { handlers[n] = h; },
      clients: {
        matchAll: async () => [{ url: origin + "/x", navigate: (u: string) => navigated.push(u), focus: async () => {} }],
        openWindow: async (u: string) => { opened.push(u); },
        claim: async () => {},
      },
      registration: { showNotification: async () => {} },
      skipWaiting: () => {},
    };
    vm.runInNewContext(sw, { self, URL });
    const evil = ["https://evil.example", "//evil.example", "/\t/evil.example", "/\n/evil.example", "/\r/evil.example", "/\\evil", "/guardian?esc=1"];
    for (const open_path of evil) {
      let p: Promise<unknown> = Promise.resolve();
      handlers.notificationclick({ notification: { close() {}, data: { open_path } }, waitUntil: (x: Promise<unknown>) => { p = x; } });
      await p;
    }
    expect(navigated.length).toBe(evil.length);
    for (const u of [...navigated, ...opened]) expect(new URL(u).origin).toBe(origin);
    expect(navigated.slice(0, 6).every((u) => u === origin + "/guardian")).toBe(true);
    expect(navigated[6]).toBe(origin + "/guardian?esc=1");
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

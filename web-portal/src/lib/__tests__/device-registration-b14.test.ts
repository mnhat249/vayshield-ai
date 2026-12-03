/**
 * B14 — đăng ký thiết bị (POST /api/v1/devices/register) trên máy yếu:
 * chờ PoW (không gửi null sớm), dùng chung 1 lần giải + 1 request, worker lỗi/timeout vẫn đăng ký,
 * 429 có thông điệp trung thực (không "thao tác quá nhanh").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as ApiClientModule from "@/lib/api-client";
import {
  searchProofOfWork,
  type PowWorkerRequest,
  type PowWorkerResponse,
} from "@/lib/device-crypto";

type ApiClient = typeof ApiClientModule;

class FakeWorker {
  static instances: FakeWorker[] = [];
  static respond: (worker: FakeWorker, req: PowWorkerRequest) => void = () => {};
  onmessage: ((ev: MessageEvent<unknown>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: ((ev: MessageEvent<unknown>) => void) | null = null;
  readonly posted: PowWorkerRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(msg: PowWorkerRequest): void {
    this.posted.push(msg);
    FakeWorker.respond(this, msg);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(data: PowWorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<unknown>);
  }
}

/** Worker giả giải THẬT (để nghiệm qua được bước kiểm lại), trả kết quả sau `delayMs`. */
function solvingWorker(delayMs: number): (worker: FakeWorker, req: PowWorkerRequest) => void {
  return (worker, req) => {
    const nonce = searchProofOfWork(req.spkiB64, req.timestamp, req.difficultyBits, 0, 1 << 26);
    setTimeout(() => worker.emit(nonce ? { type: "solved", nonce } : { type: "exhausted" }), delayMs);
  };
}

interface RegisterBody {
  public_key_spki_b64: string;
  proof_of_work: { timestamp: number; nonce: string } | null;
}

let fetchMock: ReturnType<typeof vi.fn>;
let registerBodies: RegisterBody[];
let responder: (body: RegisterBody, callIndex: number) => Response;

function created(deviceId: string): Response {
  return new Response(
    JSON.stringify({
      device_id: deviceId,
      policy_version: "p1",
      daily_wage_vnd: 350_000,
      phone_optin_expires_at: null,
      server_epoch: null,
    }),
    { status: 201, headers: { "Content-Type": "application/json" } }
  );
}

const DEVICE_ID = "01945000-1111-7222-8333-444455556666";

/** Nạp module mới, KHÔNG kích hoạt giải sớm lúc nạp (Worker chỉ được stub sau khi import). */
async function freshClient(): Promise<ApiClient> {
  vi.resetModules();
  vi.stubGlobal("Worker", undefined);
  const mod = await import("@/lib/api-client");
  vi.stubGlobal("Worker", FakeWorker);
  return mod;
}

/** Chờ bằng event loop THẬT (setImmediate không bị fake) cho tới khi điều kiện đúng. */
async function flushUntil(cond: () => boolean, label: string): Promise<void> {
  // performance.now() không bị fake (toFake chỉ gồm setTimeout/clearTimeout/Date) → giới hạn thời gian THẬT,
  // đủ rộng cho sinh khóa ECDSA khi cả bộ test chạy song song.
  const started = performance.now();
  while (performance.now() - started < 15_000) {
    if (cond()) return;
    await new Promise<void>((r) => setImmediate(r));
  }
  throw new Error(`flushUntil timeout: ${label}`);
}

beforeEach(() => {
  registerBodies = [];
  responder = () => created(DEVICE_ID);
  fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as RegisterBody;
    registerBodies.push(body);
    return responder(body, registerBodies.length - 1);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
  FakeWorker.respond = () => {};
});

describe("B14 ensureRegisteredDevice — PoW đáng tin cậy", () => {
  it("B14: gọi đồng thời 3 lần → đúng 1 lần giải PoW + 1 request, cùng khóa đã đăng ký", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(20);

    const results = await Promise.all([
      api.ensureRegisteredDevice(),
      api.ensureRegisteredDevice(),
      api.ensureRegisteredDevice(),
    ]);

    expect(FakeWorker.instances).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(registerBodies[0].proof_of_work).not.toBeNull();
    for (const identity of results) {
      expect(identity.deviceId).toBe(DEVICE_ID);
      // Khóa lưu kèm device_id PHẢI là khóa vừa đăng ký (nếu lệch → mọi chữ ký sau đó 401).
      expect(identity.publicKeySpkiB64).toBe(registerBodies[0].public_key_spki_b64);
    }

    await api.ensureRegisteredDevice();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("B14: PoW giải chậm 5 s (máy yếu) → chờ, request register CÓ proof_of_work (không gửi null sớm)", async () => {
    const api = await freshClient();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date("2026-12-03T08:00:00Z"));
    FakeWorker.respond = solvingWorker(5_000);

    const pending = api.ensureRegisteredDevice();
    await flushUntil(() => FakeWorker.instances.length === 1 && FakeWorker.instances[0].posted.length === 1, "worker");

    await vi.advanceTimersByTimeAsync(4_999);
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    const identity = await pending;

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const pow = registerBodies[0].proof_of_work;
    expect(pow).not.toBeNull();
    expect(pow!.timestamp).toBe(Math.floor(new Date("2026-12-03T08:00:00Z").getTime() / 1000));
    expect(identity.deviceId).toBe(DEVICE_ID);
  });

  it("B14: worker lỗi → proof_of_work null, vẫn đăng ký (không treo)", async () => {
    const api = await freshClient();
    FakeWorker.respond = (worker) =>
      setTimeout(() => worker.onerror?.(new Event("error") as ErrorEvent), 1);

    const identity = await api.ensureRegisteredDevice();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(registerBodies[0].proof_of_work).toBeNull();
    expect(identity.deviceId).toBe(DEVICE_ID);
  });

  it("B14: worker timeout (hết ngân sách 20 s) → proof_of_work null, vẫn đăng ký, terminate worker", async () => {
    const api = await freshClient();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    FakeWorker.respond = () => {}; // im lặng mãi

    const pending = api.ensureRegisteredDevice();
    await flushUntil(() => FakeWorker.instances.length === 1 && FakeWorker.instances[0].posted.length === 1, "worker");

    await vi.advanceTimersByTimeAsync(19_000);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    const identity = await pending;

    expect(registerBodies[0].proof_of_work).toBeNull();
    expect(identity.deviceId).toBe(DEVICE_ID);
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("B14: giải sớm (prewarm) rồi đăng ký → dùng lại đúng nghiệm, không giải trùng", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(5);

    api.prewarmDeviceRegistration();
    await flushUntil(() => FakeWorker.instances.length === 1, "prewarm worker");
    await api.ensureRegisteredDevice();

    expect(FakeWorker.instances).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(registerBodies[0].proof_of_work).not.toBeNull();
  });

  it("B14: nạp api-client trên trình duyệt có Worker → tự giải sớm khi rảnh, KHÔNG gửi request nào", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.resetModules();
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.respond = solvingWorker(5);
    const api = await import("@/lib/api-client");

    expect(FakeWorker.instances).toHaveLength(0); // không chiếm CPU lúc hydrate
    await vi.advanceTimersByTimeAsync(1_000);
    await flushUntil(() => FakeWorker.instances.length === 1 && FakeWorker.instances[0].posted.length === 1, "auto prewarm");
    expect(FakeWorker.instances[0].posted[0].difficultyBits).toBe(18); // giữ nguyên độ khó backend
    await vi.advanceTimersByTimeAsync(5);
    expect(fetchMock).not.toHaveBeenCalled();

    await api.ensureRegisteredDevice();
    expect(FakeWorker.instances).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(registerBodies[0].proof_of_work).not.toBeNull();
  });

  it("B14: nghiệm giải sớm đã quá cũ (> 4 phút, backend chỉ nhận ±300 s) → giải lại với timestamp mới", async () => {
    const api = await freshClient();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const t0 = new Date("2026-12-03T08:00:00Z").getTime();
    vi.setSystemTime(t0);
    FakeWorker.respond = solvingWorker(10);

    api.prewarmDeviceRegistration();
    await flushUntil(() => FakeWorker.instances.length === 1 && FakeWorker.instances[0].posted.length === 1, "prewarm");
    await vi.advanceTimersByTimeAsync(10);

    vi.setSystemTime(t0 + 250_000);
    const pending = api.ensureRegisteredDevice();
    await flushUntil(() => FakeWorker.instances.length === 2 && FakeWorker.instances[1].posted.length === 1, "re-solve");
    await vi.advanceTimersByTimeAsync(10);
    await pending;

    expect(registerBodies[0].proof_of_work?.timestamp).toBe(Math.floor((t0 + 250_000) / 1000));
  });

  it("B14: backend từ chối PoW (lệch đồng hồ → 400 body.proof_of_work.*) → thử lại 1 lần không PoW", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(1);
    responder = (_body, idx) =>
      idx === 0
        ? new Response(
            JSON.stringify({
              error: {
                code: "MALFORMED_REQUEST",
                message_vi: "Yêu cầu hỏng",
                trace_id: "t",
                details: [{ field: "body.proof_of_work.timestamp", issue: "out_of_window" }],
              },
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          )
        : created(DEVICE_ID);

    const identity = await api.ensureRegisteredDevice();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(registerBodies[0].proof_of_work).not.toBeNull();
    expect(registerBodies[1].proof_of_work).toBeNull();
    expect(registerBodies[1].public_key_spki_b64).toBe(registerBodies[0].public_key_spki_b64);
    expect(identity.deviceId).toBe(DEVICE_ID);
  });

  it("B14: không log khóa SPKI / nghiệm PoW ra console", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(1);
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {})
    );
    await api.ensureRegisteredDevice();
    const spki = registerBodies[0].public_key_spki_b64;
    const nonce = registerBodies[0].proof_of_work?.nonce ?? "";
    for (const spy of spies) {
      for (const call of spy.mock.calls) {
        const text = call.map((x) => String(x)).join(" ");
        expect(text).not.toContain(spki);
        if (nonce) expect(text).not.toContain(`:${nonce}`);
      }
      spy.mockRestore();
    }
  });
});

describe("B14 ensureRegisteredDevice — 429 thông điệp trung thực", () => {
  function rateLimited(headers: Record<string, string>): Response {
    return new Response(
      JSON.stringify({
        error: {
          code: "RATE_LIMITED",
          message_vi: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
          trace_id: "trace-429",
          details: [],
        },
      }),
      { status: 429, headers: { "Content-Type": "application/json", ...headers } }
    );
  }

  it("B14: 429 + Retry-After 1800 → nói rõ mạng có nhiều thiết bị, thử lại sau 30 phút, không 'quá nhanh'", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(1);
    responder = () => rateLimited({ "Retry-After": "1800" });

    const err = await api.ensureRegisteredDevice().then(
      () => null,
      (e: unknown) => e
    );

    expect(err).toBeInstanceOf(api.ApiClientError);
    const apiErr = err as InstanceType<ApiClient["ApiClientError"]>;
    expect(apiErr.status).toBe(429);
    expect(apiErr.code).toBe("RATE_LIMITED");
    expect(apiErr.traceId).toBe("trace-429");
    expect(apiErr.message).not.toMatch(/quá nhanh|hơi nhanh|thao tác/i);
    expect(apiErr.message).toMatch(/nhiều thiết bị/);
    expect(apiErr.message).toMatch(/30 phút/);
  });

  it("B14: 429 không đọc được Retry-After (CORS) → vẫn thông điệp trung thực, không 'quá nhanh'", async () => {
    const api = await freshClient();
    FakeWorker.respond = solvingWorker(1);
    responder = () => rateLimited({});

    const err = (await api.ensureRegisteredDevice().then(
      () => null,
      (e: unknown) => e
    )) as Error;

    expect(err).toBeInstanceOf(api.ApiClientError);
    expect(err.message).not.toMatch(/quá nhanh|hơi nhanh|thao tác/i);
    expect(err.message).toMatch(/nhiều thiết bị/);
  });
});

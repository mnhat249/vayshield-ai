/**
 * B14 — PoW đăng ký thiết bị phải tin cậy trên máy yếu:
 * vòng giải thuần (SHA-256 đồng bộ + midstate) dùng chung giữa Web Worker và fallback main-thread,
 * nghiệm khớp byte-for-byte thuật toán verify của backend (fixture sinh bằng verify_proof_of_work thật).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import parity from "./fixtures/pow-backend-parity.json";
import {
  countLeadingZeroBits,
  searchProofOfWork,
  sha256Bytes,
  sha256Sync,
  solveProofOfWork,
  type PowWorkerRequest,
  type PowWorkerResponse,
} from "@/lib/device-crypto";

interface ParityCase {
  spki_b64: string;
  timestamp: number;
  difficulty_bits: number;
  first_valid_nonce: string;
}

const CASES: ParityCase[] = parity.cases;

function pseudoRandomBytes(length: number, seed: number): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed >>> 0;
  for (let i = 0; i < length; i += 1) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

async function backendStyleBits(spki: string, timestamp: number, nonce: string): Promise<number> {
  // Đúng input backend: sha256(f"{spki_b64}:{timestamp}:{nonce}".encode())
  const digest = await sha256Bytes(new TextEncoder().encode(`${spki}:${timestamp}:${nonce}`));
  return countLeadingZeroBits(digest);
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static respond: (worker: FakeWorker, req: PowWorkerRequest) => void = () => {};
  onmessage: ((ev: MessageEvent<unknown>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: ((ev: MessageEvent<unknown>) => void) | null = null;
  readonly url: string;
  readonly options: WorkerOptions | undefined;
  readonly posted: PowWorkerRequest[] = [];
  terminated = false;

  constructor(url: string | URL, options?: WorkerOptions) {
    this.url = String(url);
    this.options = options;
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

/** Factory như production (api-client.createPowWorker) nhưng dùng Worker global đã stub. */
const WITH_WORKER = {
  createWorker: () => new Worker(new URL("../pow.worker.ts", import.meta.url), { type: "module" }),
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  FakeWorker.instances = [];
  FakeWorker.respond = () => {};
});

describe("B14 parity — SHA-256 thuần khớp WebCrypto", () => {
  it("B14: sha256Sync == crypto.subtle.digest cho mọi độ dài 0..300 byte (biên khối 55/56/63/64/119/120)", async () => {
    for (let len = 0; len <= 300; len += 1) {
      const data = pseudoRandomBytes(len, len * 7919 + 1);
      const expected = await sha256Bytes(data);
      expect(Array.from(sha256Sync(data)), `len=${len}`).toEqual(Array.from(expected));
    }
  });
});

describe("B14 parity — nghiệm web được thuật toán verify backend chấp nhận", () => {
  it.each(CASES)(
    "B14: searchProofOfWork tìm đúng nonce đầu tiên mà backend verify_proof_of_work chấp nhận ($difficulty_bits bit)",
    async (c) => {
      const nonce = searchProofOfWork(c.spki_b64, c.timestamp, c.difficulty_bits, 0, 1 << 20);
      // Duyệt tuần tự từ 0 như script backend → cùng nonce đầu tiên ⇔ input hash khớp byte-for-byte.
      expect(nonce).toBe(c.first_valid_nonce);
      expect(await backendStyleBits(c.spki_b64, c.timestamp, c.first_valid_nonce)).toBeGreaterThanOrEqual(
        c.difficulty_bits
      );
    }
  );

  it("B14: searchProofOfWork tiếp tục đúng khi bắt đầu giữa chừng và trả null khi hết khoảng", () => {
    const c = CASES[2];
    const first = Number(c.first_valid_nonce);
    expect(searchProofOfWork(c.spki_b64, c.timestamp, c.difficulty_bits, 0, first)).toBeNull();
    expect(searchProofOfWork(c.spki_b64, c.timestamp, c.difficulty_bits, first, 1)).toBe(
      c.first_valid_nonce
    );
  });
});

describe("B14 solveProofOfWork — Web Worker", () => {
  it("B14: giải trong Web Worker module (pow.worker.ts), kiểm lại nghiệm và terminate worker", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.respond = (worker, req) => {
      const nonce = searchProofOfWork(req.spkiB64, req.timestamp, req.difficultyBits, 0, 1 << 24);
      setTimeout(() => worker.emit(nonce ? { type: "solved", nonce } : { type: "exhausted" }), 5);
    };
    const c = CASES[1];
    const sol = await solveProofOfWork(c.spki_b64, 12, 20_000, WITH_WORKER);

    expect(FakeWorker.instances).toHaveLength(1);
    const w = FakeWorker.instances[0];
    expect(w.url).toMatch(/pow\.worker/);
    expect(w.options?.type).toBe("module");
    expect(w.posted).toHaveLength(1);
    expect(w.posted[0]).toMatchObject({ spkiB64: c.spki_b64, difficultyBits: 12 });
    expect(sol).not.toBeNull();
    expect(sol!.timestamp).toBe(w.posted[0].timestamp);
    expect(await backendStyleBits(c.spki_b64, sol!.timestamp, sol!.nonce)).toBeGreaterThanOrEqual(12);
    expect(w.terminated).toBe(true);
  });

  it("B14: worker trả nghiệm sai → null (không gửi PoW hỏng để bị 400)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.respond = (worker) => setTimeout(() => worker.emit({ type: "solved", nonce: "not-a-solution" }), 1);
    const sol = await solveProofOfWork(CASES[0].spki_b64, 18, 20_000, WITH_WORKER);
    expect(sol).toBeNull();
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("B14: worker lỗi (onerror) → null ngay, không treo", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.respond = (worker) => setTimeout(() => worker.onerror?.(new Event("error") as ErrorEvent), 1);
    const sol = await solveProofOfWork(CASES[0].spki_b64, 18, 20_000, WITH_WORKER);
    expect(sol).toBeNull();
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("B14: worker im lặng → hết ngân sách thì null + terminate", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubGlobal("Worker", FakeWorker);
    let result: unknown = "pending";
    void solveProofOfWork(CASES[0].spki_b64, 18, 20_000, WITH_WORKER).then((r) => {
      result = r;
    });
    await vi.advanceTimersByTimeAsync(19_999);
    expect(result).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toBeNull();
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("B14: huỷ bằng AbortSignal → null + terminate (huỷ được)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const ctrl = new AbortController();
    const pending = solveProofOfWork(CASES[0].spki_b64, 18, 20_000, { ...WITH_WORKER, signal: ctrl.signal });
    ctrl.abort();
    expect(await pending).toBeNull();
    expect(FakeWorker.instances[0].terminated).toBe(true);

    const pre = new AbortController();
    pre.abort();
    expect(await solveProofOfWork(CASES[0].spki_b64, 18, 20_000, { ...WITH_WORKER, signal: pre.signal })).toBeNull();
  });

  it("B14: không khởi tạo được Worker (CSP/bundler) → fallback main-thread vẫn ra nghiệm", async () => {
    class ThrowingWorker {
      constructor() {
        throw new Error("blocked");
      }
    }
    vi.stubGlobal("Worker", ThrowingWorker);
    const c = CASES[0];
    const sol = await solveProofOfWork(c.spki_b64, 8, 5_000, WITH_WORKER);
    expect(sol).not.toBeNull();
    expect(await backendStyleBits(c.spki_b64, sol!.timestamp, sol!.nonce)).toBeGreaterThanOrEqual(8);
  });
});

describe("B14 solveProofOfWork — fallback khi typeof Worker === 'undefined'", () => {
  it("B14: không có Worker → giải trên main thread theo lát nhỏ, nhường event loop, nghiệm khớp backend", async () => {
    expect(typeof Worker).toBe("undefined"); // jsdom
    const c = CASES[2]; // nghiệm đầu tiên ở nonce 23586 → buộc phải qua nhiều lát
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(c.timestamp * 1000);

    let yielded = false;
    const pending = solveProofOfWork(c.spki_b64, c.difficulty_bits, 20_000);
    setTimeout(() => {
      yielded = true;
    }, 0);
    const sol = await pending;

    expect(sol).toEqual({ timestamp: c.timestamp, nonce: c.first_valid_nonce });
    expect(yielded).toBe(true); // UI không bị chặn suốt vòng giải
  });

  it("B14: fallback hết ngân sách → null (độ khó bất khả thi)", async () => {
    const started = Date.now();
    const sol = await solveProofOfWork(CASES[0].spki_b64, 64, 60);
    expect(sol).toBeNull();
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe("B14 pow.worker.ts — handler trong worker", () => {
  it("B14: worker nhận yêu cầu, trả đúng nonce đầu tiên khớp backend; từ chối message hỏng", async () => {
    const posted: unknown[] = [];
    const scope: {
      onmessage: ((ev: MessageEvent<unknown>) => void) | null;
      postMessage: (msg: unknown) => void;
    } = { onmessage: null, postMessage: (msg) => posted.push(msg) };
    vi.stubGlobal("self", scope);
    vi.resetModules();
    await import("@/lib/pow.worker");
    expect(scope.onmessage).toBeTypeOf("function");

    const c = CASES[1];
    const req: PowWorkerRequest = {
      spkiB64: c.spki_b64,
      timestamp: c.timestamp,
      difficultyBits: c.difficulty_bits,
    };
    scope.onmessage?.({ data: req } as MessageEvent<unknown>);
    expect(posted).toEqual([{ type: "solved", nonce: c.first_valid_nonce }]);

    scope.onmessage?.({ data: { spkiB64: 42 } } as MessageEvent<unknown>);
    expect(posted[1]).toEqual({ type: "invalid" });
  });
});

describe("B14 — ràng buộc đóng gói", () => {
  it("B14: device-crypto.ts không dùng import.meta (e2e Playwright nạp nó trong Node CommonJS)", async () => {
    const { readFileSync } = await import("node:fs");
    const code = readFileSync("src/lib/device-crypto.ts", "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/import\.meta/);
  });

  it("B14: api-client tạo worker module từ pow.worker.ts qua new URL(..., import.meta.url)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/api-client.ts", "utf8");
    expect(src).toMatch(
      /new Worker\(new URL\("\.\/pow\.worker\.ts", import\.meta\.url\), \{ type: "module" \}\)/
    );
  });
});

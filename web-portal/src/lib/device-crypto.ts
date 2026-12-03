/**
 * Quản lý định danh thiết bị ẩn danh bằng khóa ECDSA P-256 (WebCrypto) + IndexedDB
 * và ký header X-VayShield-Device-Signature khớp 100% backend/app/security/device_auth.py.
 *
 * - Khóa riêng tư đặt extractable=false (chống đọc trộm khỏi JS).
 * - Ký chữ ký IEEE P1363 64-byte raw r||s, mã hóa Base64URL (backend tự chuẩn hóa sang DER).
 * - Thông điệp chuẩn: METHOD "\n" PATH?QUERY "\n" ts "\n" hex(sha256(raw_body)).
 */

const DB_NAME = "vayshield_device_keystore_v1";
const STORE_NAME = "keys";
const KEY_RECORD_ID = "primary_device";

export interface StoredDeviceIdentity {
  deviceId: string | null;
  publicKeySpkiB64: string;
  keyPair: CryptoKeyPair;
  registeredAt: string | null;
}

export interface ProofOfWorkSolution {
  timestamp: number;
  nonce: string;
}

// Bộ đệm trong RAM dùng song song (và làm fallback cho môi trường không có IndexedDB như jsdom)
let memoryIdentity: StoredDeviceIdentity | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return new Uint8Array(digest);
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  return bytesToHex(await sha256Bytes(data));
}

export function countLeadingZeroBits(digest: Uint8Array): number {
  let bits = 0;
  for (let i = 0; i < digest.length; i += 1) {
    const byte = digest[i];
    if (byte === 0) {
      bits += 8;
      continue;
    }
    bits += Math.clz32(byte) - 24;
    break;
  }
  return bits;
}

// ---------------------------------------------------------------------------
// Proof-of-Work Hashcash cho POST /api/v1/devices/register (B14).
// Input hash khớp byte-for-byte backend/app/services/audit_pipeline/registration.py:
//   sha256(f"{spki_b64}:{timestamp}:{nonce}".encode()) có ≥ difficulty_bits bit 0 đầu.
// Vòng giải dùng SHA-256 THUẦN đồng bộ (không await từng hash) + "midstate" của tiền tố cố định
// → mỗi nonce chỉ tốn 1–2 lần nén thay vì 1 Promise WebCrypto; chạy trong Web Worker
// (`pow.worker.ts`), fallback main-thread chia lát nhỏ khi không có Worker.
// ---------------------------------------------------------------------------

const SHA256_K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_IV = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

/** Hàm nén SHA-256 trên 1 khối 64 byte (FIPS 180-4), cập nhật `state` tại chỗ. */
function sha256Compress(state: Int32Array, block: Uint8Array, offset: number, w: Int32Array): void {
  for (let i = 0; i < 16; i += 1) {
    const j = offset + i * 4;
    w[i] = (block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3];
  }
  for (let i = 16; i < 64; i += 1) {
    const x = w[i - 15];
    const y = w[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = state[0];
  let b = state[1];
  let c = state[2];
  let d = state[3];
  let e = state[4];
  let f = state[5];
  let g = state[6];
  let h = state[7];
  for (let i = 0; i < 64; i += 1) {
    const bigS1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + bigS1 + ch + SHA256_K[i] + w[i]) | 0;
    const bigS0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (bigS0 + maj) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  state[0] = (state[0] + a) | 0;
  state[1] = (state[1] + b) | 0;
  state[2] = (state[2] + c) | 0;
  state[3] = (state[3] + d) | 0;
  state[4] = (state[4] + e) | 0;
  state[5] = (state[5] + f) | 0;
  state[6] = (state[6] + g) | 0;
  state[7] = (state[7] + h) | 0;
}

/** Ghi độ dài thông điệp (bit, big-endian 64-bit) vào 8 byte cuối khối đệm kết thúc tại `end`. */
function writeBitLength(buf: Uint8Array, end: number, byteLength: number): void {
  const hi = Math.floor(byteLength / 0x20000000); // (byteLength * 8) / 2^32
  const lo = (byteLength * 8) >>> 0;
  buf[end - 8] = (hi >>> 24) & 0xff;
  buf[end - 7] = (hi >>> 16) & 0xff;
  buf[end - 6] = (hi >>> 8) & 0xff;
  buf[end - 5] = hi & 0xff;
  buf[end - 4] = (lo >>> 24) & 0xff;
  buf[end - 3] = (lo >>> 16) & 0xff;
  buf[end - 2] = (lo >>> 8) & 0xff;
  buf[end - 1] = lo & 0xff;
}

/** SHA-256 thuần đồng bộ (dùng cho PoW trong worker + test parity với WebCrypto). */
export function sha256Sync(data: Uint8Array): Uint8Array {
  const padded = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  writeBitLength(padded, padded.length, data.length);
  const state = Int32Array.from(SHA256_IV);
  const w = new Int32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    sha256Compress(state, padded, off, w);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i += 1) {
    out[i * 4] = (state[i] >>> 24) & 0xff;
    out[i * 4 + 1] = (state[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (state[i] >>> 8) & 0xff;
    out[i * 4 + 3] = state[i] & 0xff;
  }
  return out;
}

function leadingZeroBitsOfState(state: Int32Array): number {
  let bits = 0;
  for (let i = 0; i < 8; i += 1) {
    const v = state[i];
    if (v === 0) {
      bits += 32;
      continue;
    }
    return bits + Math.clz32(v);
  }
  return bits;
}

/** Chuỗi đúng như backend băm: `${spki_b64}:${timestamp}:${nonce}`. */
export function proofOfWorkInput(spkiB64: string, timestamp: number, nonce: string): string {
  return `${spkiB64}:${timestamp}:${nonce}`;
}

/** Kiểm 1 nghiệm theo đúng thuật toán verify của backend (đủ bit 0 đầu, nonce 1..64 ký tự). */
export function isValidProofOfWork(
  spkiB64: string,
  timestamp: number,
  nonce: string,
  difficultyBits: number
): boolean {
  if (nonce.length < 1 || nonce.length > 64) return false;
  const digest = sha256Sync(new TextEncoder().encode(proofOfWorkInput(spkiB64, timestamp, nonce)));
  return countLeadingZeroBits(digest) >= difficultyBits;
}

/**
 * Hàm THUẦN (không I/O, không await) dùng chung giữa Web Worker và fallback main-thread:
 * duyệt nonce thập phân `startNonce .. startNonce+count-1`, trả nonce ĐẦU TIÊN đạt độ khó hoặc null.
 */
export function searchProofOfWork(
  spkiB64: string,
  timestamp: number,
  difficultyBits: number,
  startNonce: number,
  count: number
): string | null {
  if (difficultyBits <= 0) return String(startNonce);
  const prefix = new TextEncoder().encode(proofOfWorkInput(spkiB64, timestamp, ""));
  const w = new Int32Array(64);
  // Midstate: nén trước các khối 64 byte đầy đủ của tiền tố cố định (SPKI ~124 ký tự).
  const midstate = Int32Array.from(SHA256_IV);
  const fullBlocks = Math.floor(prefix.length / 64);
  for (let b = 0; b < fullBlocks; b += 1) {
    sha256Compress(midstate, prefix, b * 64, w);
  }
  const remainder = prefix.subarray(fullBlocks * 64);
  const tail = new Uint8Array(128);
  tail.set(remainder);
  const state = new Int32Array(8);
  const end = startNonce + count;

  for (let nonce = startNonce; nonce < end; nonce += 1) {
    const digits = String(nonce);
    let pos = remainder.length;
    for (let i = 0; i < digits.length; i += 1) {
      tail[pos] = digits.charCodeAt(i);
      pos += 1;
    }
    tail[pos] = 0x80;
    pos += 1;
    const tailLen = pos + 8 <= 64 ? 64 : 128;
    tail.fill(0, pos, tailLen - 8);
    writeBitLength(tail, tailLen, prefix.length + digits.length);
    state.set(midstate);
    sha256Compress(state, tail, 0, w);
    if (tailLen === 128) sha256Compress(state, tail, 64, w);
    if (leadingZeroBitsOfState(state) >= difficultyBits) return digits;
  }
  return null;
}

/** Thông điệp main thread → `pow.worker.ts`. */
export interface PowWorkerRequest {
  spkiB64: string;
  timestamp: number;
  difficultyBits: number;
}

/** Thông điệp `pow.worker.ts` → main thread. */
export type PowWorkerResponse =
  | { type: "solved"; nonce: string }
  | { type: "exhausted" }
  | { type: "invalid" };

/** Trần số nonce thử (2^30 ≫ 2^18 trung bình) — nonce ≤ 10 chữ số, hợp lệ max_length=64 của backend. */
export const POW_MAX_NONCE = 2 ** 30;
/** Lát main-thread: vài ms/lát rồi nhường event loop để UI không đơ. */
const POW_MAIN_THREAD_CHUNK = 4096;

export function isPowWorkerRequest(value: unknown): value is PowWorkerRequest {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.spkiB64 === "string" &&
    v.spkiB64.length > 0 &&
    typeof v.timestamp === "number" &&
    Number.isInteger(v.timestamp) &&
    v.timestamp >= 0 &&
    typeof v.difficultyBits === "number" &&
    Number.isInteger(v.difficultyBits) &&
    v.difficultyBits >= 0 &&
    v.difficultyBits <= 256
  );
}

/** Xử lý 1 yêu cầu trong worker (thuần, test được không cần Worker thật). */
export function handlePowWorkerRequest(data: unknown): PowWorkerResponse {
  if (!isPowWorkerRequest(data)) return { type: "invalid" };
  const nonce = searchProofOfWork(data.spkiB64, data.timestamp, data.difficultyBits, 0, POW_MAX_NONCE);
  return nonce === null ? { type: "exhausted" } : { type: "solved", nonce };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function solveOnMainThread(
  spkiB64: string,
  timestamp: number,
  difficultyBits: number,
  maxMs: number,
  signal: AbortSignal | undefined
): Promise<ProofOfWorkSolution | null> {
  const deadline = Date.now() + maxMs;
  for (let start = 0; start < POW_MAX_NONCE; start += POW_MAIN_THREAD_CHUNK) {
    if (signal?.aborted || Date.now() > deadline) return null;
    const nonce = searchProofOfWork(spkiB64, timestamp, difficultyBits, start, POW_MAIN_THREAD_CHUNK);
    if (nonce !== null) return { timestamp, nonce };
    await yieldToEventLoop();
  }
  return null;
}

function readSolvedNonce(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const v = data as Record<string, unknown>;
  return v.type === "solved" && typeof v.nonce === "string" ? v.nonce : null;
}

function solveInWorker(
  worker: Worker,
  spkiB64: string,
  timestamp: number,
  difficultyBits: number,
  maxMs: number,
  signal: AbortSignal | undefined
): Promise<ProofOfWorkSolution | null> {
  if (signal?.aborted) {
    worker.terminate();
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    // finish chỉ được gọi bất đồng bộ (sau postMessage / hết giờ / abort) → timer đã khởi tạo.
    const timer = setTimeout(() => finish(null), maxMs);
    const onAbort = (): void => finish(null);
    function finish(result: ProofOfWorkSolution | null): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
      resolve(result);
    }

    worker.onmessage = (ev: MessageEvent<unknown>) => {
      const nonce = readSolvedNonce(ev.data);
      // Kiểm lại 1 hash trên main thread: nghiệm hỏng → null (hạn mức thường) thay vì bị 400.
      if (nonce !== null && isValidProofOfWork(spkiB64, timestamp, nonce, difficultyBits)) {
        finish({ timestamp, nonce });
        return;
      }
      finish(null);
    };
    worker.onerror = (ev: ErrorEvent) => {
      ev.preventDefault?.();
      finish(null);
    };
    worker.onmessageerror = () => finish(null);
    signal?.addEventListener("abort", onAbort);
    const request: PowWorkerRequest = { spkiB64, timestamp, difficultyBits };
    worker.postMessage(request);
  });
}

/**
 * Tạo Web Worker chạy `pow.worker.ts`. Do api-client.ts cung cấp (chứa `import.meta.url` cho bundler) —
 * file này KHÔNG dùng `import.meta` vì e2e Playwright nạp nó trong Node CommonJS.
 */
export type PowWorkerFactory = () => Worker;

/**
 * Giải Hashcash PoW (tùy chọn cho POST /api/v1/devices/register) KHÔNG chặn UI:
 * - Có `Worker` + `createWorker` → giải trong `pow.worker.ts`; lỗi/timeout/huỷ → null.
 * - Không có `Worker`/factory (hoặc trình duyệt chặn tạo worker) → fallback main-thread chia lát nhỏ.
 * Hết ngân sách `maxMs` → null (client gửi `proof_of_work: null`, dùng hạn mức thường).
 */
export function solveProofOfWork(
  spkiB64: string,
  difficultyBits = 18,
  maxMs = 20_000,
  options?: { signal?: AbortSignal; createWorker?: PowWorkerFactory }
): Promise<ProofOfWorkSolution | null> {
  const timestamp = Math.floor(Date.now() / 1000);
  if (difficultyBits <= 0) {
    return Promise.resolve({ timestamp, nonce: "0" });
  }
  const signal = options?.signal;
  if (typeof Worker === "undefined" || !options?.createWorker) {
    return solveOnMainThread(spkiB64, timestamp, difficultyBits, maxMs, signal);
  }
  let worker: Worker;
  try {
    worker = options.createWorker();
  } catch {
    return solveOnMainThread(spkiB64, timestamp, difficultyBits, maxMs, signal);
  }
  return solveInWorker(worker, spkiB64, timestamp, difficultyBits, maxMs, signal);
}

function openKeyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readStoredIdentity(): Promise<StoredDeviceIdentity | null> {
  if (memoryIdentity) return memoryIdentity;
  const db = await openKeyDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(KEY_RECORD_ID);
      req.onsuccess = () => {
        const val = req.result as StoredDeviceIdentity | undefined;
        if (val && val.keyPair && val.publicKeySpkiB64) {
          memoryIdentity = val;
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeStoredIdentity(identity: StoredDeviceIdentity): Promise<void> {
  memoryIdentity = identity;
  const db = await openKeyDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(identity, KEY_RECORD_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearStoredDeviceIdentity(): Promise<void> {
  memoryIdentity = null;
  pendingKeyCreation = null;
  const db = await openKeyDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(KEY_RECORD_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// Dùng chung 1 lần tạo khóa cho mọi lời gọi đồng thời (giải PoW sớm + đăng ký song song) —
// nếu mỗi lời gọi tự sinh khóa, device_id có thể bị lưu kèm khóa KHÁC khóa đã đăng ký → mọi chữ ký 401.
let pendingKeyCreation: Promise<StoredDeviceIdentity> | null = null;

export function getOrCreateDeviceKeyPair(): Promise<StoredDeviceIdentity> {
  if (memoryIdentity) return Promise.resolve(memoryIdentity);
  if (pendingKeyCreation) return pendingKeyCreation;
  const creation = loadOrCreateDeviceKeyPair();
  pendingKeyCreation = creation;
  const clear = (): void => {
    if (pendingKeyCreation === creation) pendingKeyCreation = null;
  };
  creation.then(clear, clear);
  return creation;
}

async function loadOrCreateDeviceKeyPair(): Promise<StoredDeviceIdentity> {
  const existing = await readStoredIdentity();
  if (existing) return existing;

  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );
  const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
  const identity: StoredDeviceIdentity = {
    deviceId: null,
    publicKeySpkiB64: bytesToBase64(new Uint8Array(spki)),
    keyPair,
    registeredAt: null,
  };
  await writeStoredIdentity(identity);
  return identity;
}

/**
 * Lưu `device_id` backend cấp. Truyền `registeredIdentity` = đúng khóa vừa gửi lên register
 * để không bao giờ gắn device_id với một khóa khác.
 */
export async function saveRegisteredDeviceId(
  deviceId: string,
  registeredIdentity?: StoredDeviceIdentity
): Promise<StoredDeviceIdentity> {
  const current = registeredIdentity ?? (await getOrCreateDeviceKeyPair());
  const updated: StoredDeviceIdentity = {
    ...current,
    deviceId,
    registeredAt: new Date().toISOString(),
  };
  await writeStoredIdentity(updated);
  return updated;
}

export async function canonicalDeviceMessage(
  method: string,
  pathAndQuery: string,
  ts: number,
  bodyBytes: Uint8Array
): Promise<Uint8Array> {
  const bodyHashHex = await sha256Hex(bodyBytes);
  const payload = `${method.toUpperCase()}\n${pathAndQuery}\n${ts}\n${bodyHashHex}`;
  return new TextEncoder().encode(payload);
}

/**
 * Tạo giá trị header `X-VayShield-Device-Signature` hợp lệ theo backend/app/security/device_auth.py.
 */
export async function signDeviceRequestHeader(params: {
  identity: StoredDeviceIdentity;
  method: string;
  pathAndQuery: string;
  bodyBytes: Uint8Array;
  timestampSeconds?: number;
}): Promise<string> {
  const { identity, method, pathAndQuery, bodyBytes } = params;
  if (!identity.deviceId) {
    throw new Error("Thiết bị chưa được cấp mã định danh ẩn danh.");
  }
  const ts = params.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const message = await canonicalDeviceMessage(method, pathAndQuery, ts, bodyBytes);
  const msgCopy = new Uint8Array(message.byteLength);
  msgCopy.set(message);
  const rawSig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    identity.keyPair.privateKey,
    msgCopy
  );
  const sigB64Url = bytesToBase64Url(new Uint8Array(rawSig));
  return `v1;device_id=${identity.deviceId};ts=${ts};sig=${sigB64Url}`;
}

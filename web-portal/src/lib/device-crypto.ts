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

/**
 * Giải Hashcash PoW nhẹ (tùy chọn cho POST /api/v1/devices/register).
 * Nếu máy quá chậm quá ngân sách thời gian (maxMs), trả về null để dùng hạn mức thường,
 * không bao giờ làm đơ giao diện người mới.
 */
export async function solveProofOfWork(
  spkiB64: string,
  difficultyBits = 18,
  maxMs = 900
): Promise<ProofOfWorkSolution | null> {
  if (difficultyBits <= 0) {
    return { timestamp: Math.floor(Date.now() / 1000), nonce: "0" };
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const prefix = `${spkiB64}:${timestamp}:`;
  const encoder = new TextEncoder();
  const started = performance.now();

  for (let nonce = 0; nonce < 500_000; nonce += 1) {
    if (nonce > 0 && nonce % 256 === 0 && performance.now() - started > maxMs) {
      return null;
    }
    const candidate = encoder.encode(`${prefix}${nonce}`);
    const digest = await sha256Bytes(candidate);
    if (countLeadingZeroBits(digest) >= difficultyBits) {
      return { timestamp, nonce: String(nonce) };
    }
  }
  return null;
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

export async function getOrCreateDeviceKeyPair(): Promise<StoredDeviceIdentity> {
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

export async function saveRegisteredDeviceId(deviceId: string): Promise<StoredDeviceIdentity> {
  const current = await getOrCreateDeviceKeyPair();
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

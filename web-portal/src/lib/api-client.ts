/**
 * VayShield AI Typed API Client — đồng bộ 100% với contracts/openapi.yaml,
 * contracts/sse-events.schema.json và contracts/ws-protocol.json.
 */
import {
  clearStoredDeviceIdentity,
  getOrCreateDeviceKeyPair,
  saveRegisteredDeviceId,
  signDeviceRequestHeader,
  solveProofOfWork,
  type ProofOfWorkSolution,
  type StoredDeviceIdentity,
} from "./device-crypto";
import { deviceRegistrationRateLimitedMessage, friendlyErrorMessage } from "./microcopy";
import type {
  AuditErrorEvent,
  AuditFieldsExtractedEvent,
  AuditLegalExplainedEvent,
  AuditSanitizedEvent,
  AuditVerdictComputedEvent,
  AuditVietqrDecodedEvent,
  ConsentToggles,
  DeviceRegisterResponse,
  DeviceWipeResponse,
  EscalateRequest,
  EscalateResponse,
  EvaluateResponseRequest,
  EvaluateResponseResult,
  GoldenHourDossierRequest,
  GoldenHourDossierResponse,
  JourneyBootstrapResponse,
  JourneyStateResponse,
  PairConfirmRequest,
  PairConfirmResponse,
  PairInitRequest,
  PairInitResponse,
  QuickCalculateRequest,
  RecalculateRequest,
  RecalculateResponse,
  SandboxSessionCreateResponse,
  SendRescueCardRequest,
  SendRescueCardResponse,
  ShieldArmRequest,
  ShieldArmResponse,
  SimulateEventRequest,
  SimulateEventResponse,
  TtsRequest,
  TtsResponse,
  VerdictSummary,
  VoiceTermsResponse,
  WsTicketResponse,
} from "./sse-types";

export const APP_VERSION = "1.0.0-web";

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/g, "");
  return "http://localhost:8000";
}

export function getWsUrl(wsPath: string, ticket: string): string {
  const base = getApiBaseUrl();
  const parsed = new URL(base);
  const wsProto = parsed.protocol === "https:" ? "wss:" : "ws:";
  const cleanPath = wsPath.startsWith("/") ? wsPath : `/${wsPath}`;
  return `${wsProto}//${parsed.host}${cleanPath}?ticket=${encodeURIComponent(ticket)}`;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly traceId?: string;
  readonly details?: Array<{ field: string; issue: string }>;

  constructor(params: {
    status: number;
    message: string;
    code?: string;
    traceId?: string;
    details?: Array<{ field: string; issue: string }>;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.traceId = params.traceId;
    this.details = params.details;
  }
}

export interface BorrowerAuthOptions {
  sandboxToken?: string | null;
  dailyWageVnd?: number;
  consents?: ConsentToggles;
}

const DEFAULT_CONSENTS: ConsentToggles = {
  contract_scan: true,
  shield_monitoring: true,
  family_link: false,
};

let pendingRegistration: Promise<StoredDeviceIdentity> | null = null;

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const data = (await res.json()) as {
      error?: {
        code?: string;
        message_vi?: string;
        trace_id?: string;
        details?: Array<{ field: string; issue: string }>;
      };
    };
    const err = data.error;
    return new ApiClientError({
      status: res.status,
      code: err?.code,
      traceId: err?.trace_id,
      details: err?.details,
      message: friendlyErrorMessage(err?.code, err?.message_vi),
    });
  } catch {
    return new ApiClientError({
      status: res.status,
      message: friendlyErrorMessage(undefined),
    });
  }
}

// --- Đăng ký thiết bị + Proof-of-Work (B14) ---------------------------------
// Backend (registration.py): PoW hợp lệ → 120 thiết bị/giờ/IP (CGNAT, Wi-Fi hội trường), không PoW → 10.
// Độ khó do backend chốt (`pow_difficulty_bits`, mặc định 18 ≈ 262.144 hash) — server không trả về,
// nên giữ khớp ở đây. Timestamp PoW chỉ được nhận trong ±300 s (POW_WINDOW_S).

/** Phải khớp `settings.pow_difficulty_bits` của backend (giữ nguyên 18 — người dùng đã chốt). */
export const DEVICE_POW_DIFFICULTY_BITS = 18;
/** Ngân sách giải tối đa; quá hạn → gửi `proof_of_work: null` (hạn mức thường), không treo. */
export const DEVICE_POW_BUDGET_MS = 20_000;
/** Nghiệm cũ hơn ngưỡng này thì giải lại (chừa biên an toàn so với cửa sổ ±300 s của backend). */
export const DEVICE_POW_MAX_AGE_S = 240;

interface PowCacheEntry {
  spkiB64: string;
  startedAtS: number;
  promise: Promise<ProofOfWorkSolution | null>;
  failed: boolean;
}

let powCache: PowCacheEntry | null = null;

/** Worker giải PoW ngoài main thread (`new URL(..., import.meta.url)` để Next/webpack tách chunk worker). */
function createPowWorker(): Worker {
  return new Worker(new URL("./pow.worker.ts", import.meta.url), { type: "module" });
}

/**
 * Dùng chung 1 lần giải PoW cho cùng khóa (giải sớm + mọi lời gọi đồng thời).
 * Giải lại khi nghiệm quá cũ hoặc lần trước thất bại (lần đăng ký sau vẫn có cơ hội gửi PoW).
 */
function getDeviceProofOfWork(spkiB64: string): Promise<ProofOfWorkSolution | null> {
  const nowS = Math.floor(Date.now() / 1000);
  if (
    powCache &&
    powCache.spkiB64 === spkiB64 &&
    !powCache.failed &&
    nowS - powCache.startedAtS < DEVICE_POW_MAX_AGE_S
  ) {
    return powCache.promise;
  }
  const entry: PowCacheEntry = {
    spkiB64,
    startedAtS: nowS,
    failed: false,
    promise: solveProofOfWork(spkiB64, DEVICE_POW_DIFFICULTY_BITS, DEVICE_POW_BUDGET_MS, {
      createWorker: createPowWorker,
    }).then(
      (solution) => {
        if (solution === null) entry.failed = true;
        return solution;
      },
      () => {
        entry.failed = true;
        return null;
      }
    ),
  };
  powCache = entry;
  return entry.promise;
}

/**
 * Bắt đầu giải PoW SỚM (khi trình duyệt rảnh sau khi trang nạp) để lúc người dùng cần thiết bị
 * — ví dụ nạn nhân bấm "Tạo hồ sơ" ở /triage — nghiệm đã sẵn. Chỉ tạo khóa cục bộ + tính toán,
 * KHÔNG gửi request nào (không tiêu hạn mức đăng ký).
 */
export function prewarmDeviceRegistration(): void {
  void (async () => {
    try {
      const identity = await getOrCreateDeviceKeyPair();
      if (identity.deviceId) return;
      await getDeviceProofOfWork(identity.publicKeySpkiB64);
    } catch {
      // Bỏ qua: ensureRegisteredDevice sẽ tự thử lại khi thật sự cần.
    }
  })();
}

if (typeof window !== "undefined" && typeof Worker === "function") {
  const schedulePrewarm = (): void => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => prewarmDeviceRegistration(), { timeout: 3_000 });
    } else {
      setTimeout(prewarmDeviceRegistration, 1_000);
    }
  };
  if (document.readyState === "complete") {
    schedulePrewarm();
  } else {
    window.addEventListener("load", schedulePrewarm, { once: true });
  }
}

/** `Retry-After` (giây hoặc HTTP-date) → số giây; không đọc được (vd CORS không expose) → null. */
function parseRetryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get("Retry-After")?.trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw);
  const at = Date.parse(raw);
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

async function deviceRegisterError(res: Response): Promise<ApiClientError> {
  const parsed = await parseErrorResponse(res);
  if (res.status !== 429) return parsed;
  // Thông điệp mặc định backend ("thao tác quá nhanh") sai sự thật với hạn mức thiết bị/IP.
  return new ApiClientError({
    status: 429,
    code: parsed.code ?? "RATE_LIMITED",
    traceId: parsed.traceId,
    details: parsed.details,
    message: deviceRegistrationRateLimitedMessage(parseRetryAfterSeconds(res)),
  });
}

/** 400 do chính PoW (lệch đồng hồ máy, nonce đã dùng…) → nên thử lại 1 lần không PoW. */
async function isProofOfWorkRejection(res: Response): Promise<boolean> {
  if (res.status !== 400) return false;
  try {
    const data = (await res.clone().json()) as {
      error?: { details?: Array<{ field?: string }> };
    };
    return (data.error?.details ?? []).some((d) =>
      (d.field ?? "").startsWith("body.proof_of_work")
    );
  } catch {
    return false;
  }
}

async function registerDeviceKey(
  identity: StoredDeviceIdentity,
  options: { dailyWageVnd?: number; consents?: ConsentToggles } | undefined
): Promise<Response> {
  const pow = await getDeviceProofOfWork(identity.publicKeySpkiB64);
  const post = (proof: ProofOfWorkSolution | null): Promise<Response> =>
    fetch(`${getApiBaseUrl()}/api/v1/devices/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        public_key_spki_b64: identity.publicKeySpkiB64,
        platform_type: "WEB_PWA" as const,
        app_version: APP_VERSION,
        daily_wage_vnd: options?.dailyWageVnd ?? 350_000,
        consents: options?.consents ?? DEFAULT_CONSENTS,
        proof_of_work: proof,
      }),
    });
  const res = await post(pow);
  if (pow && (await isProofOfWorkRejection(res))) {
    return post(null);
  }
  return res;
}

async function registerNewDevice(options?: {
  dailyWageVnd?: number;
  consents?: ConsentToggles;
}): Promise<StoredDeviceIdentity> {
  let identity = await getOrCreateDeviceKeyPair();
  let res = await registerDeviceKey(identity, options);
  if (res.status === 409) {
    // Khóa cũ từng đăng ký nhưng mất response → tạo khóa mới theo spec registration.py
    await clearStoredDeviceIdentity();
    identity = await getOrCreateDeviceKeyPair();
    res = await registerDeviceKey(identity, options);
  }
  if (!res.ok) throw await deviceRegisterError(res);
  const reg = (await res.json()) as DeviceRegisterResponse;
  powCache = null; // PoW chỉ dùng 1 lần (backend claim_proof_of_work)
  return saveRegisteredDeviceId(reg.device_id, identity);
}

/**
 * Đảm bảo thiết bị ẩn danh đã có cặp khóa ECDSA P-256 và `device_id` từ Backend.
 * Mọi lời gọi đồng thời dùng chung 1 lần đăng ký (1 lần giải PoW + 1 request).
 */
export async function ensureRegisteredDevice(options?: {
  dailyWageVnd?: number;
  consents?: ConsentToggles;
  forceNewKey?: boolean;
}): Promise<StoredDeviceIdentity> {
  // Đang có 1 lượt đăng ký chạy → nó sẽ cho ra thiết bị MỚI đăng ký; kể cả forceNewKey (401 hàng loạt)
  // cũng dùng chung, tránh mỗi request 401 tự đăng ký 1 thiết bị.
  if (pendingRegistration) return pendingRegistration;
  if (options?.forceNewKey) {
    await clearStoredDeviceIdentity();
  } else {
    const existing = await getOrCreateDeviceKeyPair();
    if (existing.deviceId) return existing;
  }
  if (pendingRegistration) return pendingRegistration;

  const registration = registerNewDevice(options);
  pendingRegistration = registration;
  const clear = (): void => {
    if (pendingRegistration === registration) pendingRegistration = null;
  };
  registration.then(clear, clear);
  return registration;
}

async function buildBorrowerAuthHeaders(params: {
  method: string;
  pathAndQuery: string;
  bodyBytes: Uint8Array;
  auth?: BorrowerAuthOptions;
  requireDeviceSignatureOnly?: boolean;
}): Promise<Record<string, string>> {
  const { method, pathAndQuery, bodyBytes, auth, requireDeviceSignatureOnly } = params;
  if (!requireDeviceSignatureOnly && auth?.sandboxToken) {
    return { "X-Sandbox-Session": auth.sandboxToken };
  }
  const identity = await ensureRegisteredDevice({
    dailyWageVnd: auth?.dailyWageVnd,
    consents: auth?.consents,
  });
  const headerVal = await signDeviceRequestHeader({
    identity,
    method,
    pathAndQuery,
    bodyBytes,
  });
  return { "X-VayShield-Device-Signature": headerVal };
}

/**
 * Tuần tự hóa FormData thành byte nguyên bản + Content-Type kèm boundary cố định
 * để tính SHA-256 khớp tuyệt đối `await request.body()` ở FastAPI BodyCachingRoute.
 */
async function serializeMultipartFormData(
  formData: FormData
): Promise<{ contentType: string; bodyBytes: Uint8Array<ArrayBuffer> }> {
  const tempRes = new Response(formData);
  const contentType = tempRes.headers.get("content-type") ?? "multipart/form-data";
  const bodyBytes = new Uint8Array(await tempRes.arrayBuffer());
  return { contentType, bodyBytes };
}

async function requestBorrowerJson<T>(params: {
  method: "GET" | "POST" | "DELETE";
  pathAndQuery: string;
  body?: unknown;
  auth?: BorrowerAuthOptions;
  requireDeviceSignatureOnly?: boolean;
  signal?: AbortSignal;
}): Promise<T> {
  const { method, pathAndQuery, body, auth, requireDeviceSignatureOnly, signal } = params;
  const jsonText = body !== undefined ? JSON.stringify(body) : "";
  const encoded = new TextEncoder().encode(jsonText);
  const bodyBytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  bodyBytes.set(encoded);

  const attempt = async (retryOn401: boolean): Promise<T> => {
    const authHeaders = await buildBorrowerAuthHeaders({
      method,
      pathAndQuery,
      bodyBytes,
      auth,
      requireDeviceSignatureOnly,
    });
    const headers: Record<string, string> = { ...authHeaders };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(`${getApiBaseUrl()}${pathAndQuery}`, {
      method,
      headers,
      body: body !== undefined ? bodyBytes : undefined,
      signal,
    });
    if (res.status === 401 && retryOn401 && !auth?.sandboxToken) {
      // Nếu DB dev vừa reset khiến device_id cũ không còn trên server, đăng ký lại 1 lần sạch sẽ
      await ensureRegisteredDevice({
        dailyWageVnd: auth?.dailyWageVnd,
        consents: auth?.consents,
        forceNewKey: true,
      });
      return attempt(false);
    }
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as T;
  };

  return attempt(true);
}

// --- Public & Sandbox ------------------------------------------------------

export async function createSandboxSession(
  vipCode?: string | null
): Promise<SandboxSessionCreateResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sandbox/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vip_code: vipCode ?? null }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as SandboxSessionCreateResponse;
}

export async function simulateSandboxEvent(
  sandboxToken: string,
  payload: SimulateEventRequest
): Promise<SimulateEventResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sandbox/simulate-event`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Sandbox-Session": sandboxToken,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as SimulateEventResponse;
}

// --- Device Privacy (Luật 91/2025) -----------------------------------------

export async function deleteMyDeviceData(
  auth?: BorrowerAuthOptions
): Promise<DeviceWipeResponse> {
  const res = await requestBorrowerJson<DeviceWipeResponse>({
    method: "DELETE",
    pathAndQuery: "/api/v1/devices/me",
    auth,
    requireDeviceSignatureOnly: true,
  });
  await clearStoredDeviceIdentity();
  return res;
}

// --- Station 2: Contract SSE Stream, Voice Terms, Recalculate --------------

export interface ContractStreamCallbacks {
  onSanitized?: (data: AuditSanitizedEvent) => void;
  onVietqrDecoded?: (data: AuditVietqrDecodedEvent) => void;
  onFieldsExtracted?: (data: AuditFieldsExtractedEvent) => void;
  onVerdictComputed?: (data: AuditVerdictComputedEvent) => void;
  onLegalExplained?: (data: AuditLegalExplainedEvent) => void;
  onErrorEvent?: (data: AuditErrorEvent) => void;
}

/**
 * Đọc khung SSE chuẩn từ một chuỗi buffer (hỗ trợ tách khung CRLF / LF và gom nhiều dòng data:).
 */
export function consumeSseChunk(
  buffer: string,
  emit: (eventName: string, dataJson: string) => void
): string {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const remainder = blocks.pop() ?? "";

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      emit(eventName, dataLines.join("\n"));
    }
  }
  return remainder;
}

export async function streamContractAudit(params: {
  images: File[];
  captureSource: "SCREENSHOT" | "CAMERA" | "SHARE_INTENT" | "GALLERY" | "SANDBOX_SAMPLE";
  sandboxSampleId?: string | null;
  fiberKey?: string;
  auth?: BorrowerAuthOptions;
  callbacks: ContractStreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const pathAndQuery = "/api/v1/audits/contract-stream";
  const form = new FormData();
  for (const img of params.images) {
    form.append("images", img, img.name);
  }
  form.append(
    "metadata_json",
    JSON.stringify({
      capture_source: params.captureSource,
      fiber_key: params.fiberKey ?? "default",
      client_compressed: true,
      sandbox_sample_id: params.sandboxSampleId ?? null,
    })
  );

  const runFetch = async (retryOn401: boolean): Promise<Response> => {
    const { contentType, bodyBytes } = await serializeMultipartFormData(form);
    const authHeaders = await buildBorrowerAuthHeaders({
      method: "POST",
      pathAndQuery,
      bodyBytes,
      auth: params.auth,
    });
    const res = await fetch(`${getApiBaseUrl()}${pathAndQuery}`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": contentType,
        Accept: "text/event-stream",
      },
      body: bodyBytes,
      signal: params.signal,
    });
    if (res.status === 401 && retryOn401 && !params.auth?.sandboxToken) {
      await ensureRegisteredDevice({
        dailyWageVnd: params.auth?.dailyWageVnd,
        consents: params.auth?.consents,
        forceNewKey: true,
      });
      return runFetch(false);
    }
    return res;
  };

  const res = await runFetch(true);
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  if (!res.body) {
    throw new ApiClientError({
      status: 502,
      message: friendlyErrorMessage("SERVICE_DEGRADED"),
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatch = (eventName: string, rawJson: string) => {
    if (eventName === "ping") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return;
    }
    switch (eventName) {
      case "audit.sanitized":
        params.callbacks.onSanitized?.(parsed as AuditSanitizedEvent);
        break;
      case "audit.vietqr_decoded":
        params.callbacks.onVietqrDecoded?.(parsed as AuditVietqrDecodedEvent);
        break;
      case "audit.fields_extracted":
        params.callbacks.onFieldsExtracted?.(parsed as AuditFieldsExtractedEvent);
        break;
      case "audit.verdict_computed":
        params.callbacks.onVerdictComputed?.(parsed as AuditVerdictComputedEvent);
        break;
      case "audit.legal_explained":
        params.callbacks.onLegalExplained?.(parsed as AuditLegalExplainedEvent);
        break;
      case "audit.error":
        params.callbacks.onErrorEvent?.(parsed as AuditErrorEvent);
        break;
      default:
        break;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    buffer = consumeSseChunk(buffer, dispatch);
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    consumeSseChunk(`${buffer}\n\n`, dispatch);
  }
}

export async function submitVoiceTerms(params: {
  transcriptText?: string | null;
  audioBlob?: Blob | null;
  dialectHint?: "BAC" | "TRUNG" | "NAM" | null;
  fiberKey?: string;
  auth?: BorrowerAuthOptions;
}): Promise<VoiceTermsResponse> {
  const pathAndQuery = "/api/v1/audits/voice-terms";
  const form = new FormData();
  form.append(
    "metadata_json",
    JSON.stringify({
      fiber_key: params.fiberKey ?? "default",
      locale: "vi-VN",
      dialect_hint: params.dialectHint ?? null,
    })
  );
  if (params.transcriptText && params.transcriptText.trim()) {
    form.append("transcript_text", params.transcriptText.trim());
  }
  if (params.audioBlob) {
    const mime = params.audioBlob.type || "audio/webm";
    const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
    form.append("audio", new File([params.audioBlob], `voice-terms.${ext}`, { type: mime }));
  }

  const run = async (retryOn401: boolean): Promise<VoiceTermsResponse> => {
    const { contentType, bodyBytes } = await serializeMultipartFormData(form);
    const authHeaders = await buildBorrowerAuthHeaders({
      method: "POST",
      pathAndQuery,
      bodyBytes,
      auth: params.auth,
    });
    const res = await fetch(`${getApiBaseUrl()}${pathAndQuery}`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": contentType,
      },
      body: bodyBytes,
    });
    if (res.status === 401 && retryOn401 && !params.auth?.sandboxToken) {
      await ensureRegisteredDevice({
        dailyWageVnd: params.auth?.dailyWageVnd,
        consents: params.auth?.consents,
        forceNewKey: true,
      });
      return run(false);
    }
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as VoiceTermsResponse;
  };

  return run(true);
}

export async function recalculateAudit(
  auditId: string,
  payload: RecalculateRequest,
  auth?: BorrowerAuthOptions
): Promise<RecalculateResponse> {
  return requestBorrowerJson<RecalculateResponse>({
    method: "POST",
    pathAndQuery: `/api/v1/audits/${encodeURIComponent(auditId)}/recalculate`,
    body: payload,
    auth,
  });
}

// --- Station 3: Shield & Family Pairing ------------------------------------

export async function armShield24h(
  payload: ShieldArmRequest,
  auth?: BorrowerAuthOptions
): Promise<ShieldArmResponse> {
  return requestBorrowerJson<ShieldArmResponse>({
    method: "POST",
    pathAndQuery: "/api/v1/shield/arm",
    body: payload,
    auth,
  });
}

export async function evaluateShieldResponse(
  payload: EvaluateResponseRequest,
  auth?: BorrowerAuthOptions
): Promise<EvaluateResponseResult> {
  return requestBorrowerJson<EvaluateResponseResult>({
    method: "POST",
    pathAndQuery: "/api/v1/shield/evaluate-response",
    body: payload,
    auth,
  });
}

export async function escalateShieldEmergency(
  payload: EscalateRequest,
  auth?: BorrowerAuthOptions
): Promise<EscalateResponse> {
  return requestBorrowerJson<EscalateResponse>({
    method: "POST",
    pathAndQuery: "/api/v1/shield/escalate",
    body: payload,
    auth,
  });
}

export async function initFamilyPairing(
  payload: PairInitRequest,
  auth?: BorrowerAuthOptions
): Promise<PairInitResponse> {
  return requestBorrowerJson<PairInitResponse>({
    method: "POST",
    pathAndQuery: "/api/v1/family/pair-init",
    body: payload,
    auth,
  });
}

export async function confirmFamilyPairing(
  payload: PairConfirmRequest
): Promise<PairConfirmResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/family/pair-confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as PairConfirmResponse;
}

export async function sendGuardianRescueCard(
  guardianToken: string,
  payload: SendRescueCardRequest
): Promise<SendRescueCardResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/family/send-rescue-card`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${guardianToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as SendRescueCardResponse;
}

export async function fetchBorrowerWsTicket(
  auth?: BorrowerAuthOptions
): Promise<WsTicketResponse> {
  return requestBorrowerJson<WsTicketResponse>({
    method: "GET",
    pathAndQuery: "/api/v1/ws-ticket",
    auth,
  });
}

export async function fetchGuardianWsTicket(
  guardianToken: string
): Promise<WsTicketResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ws-ticket`, {
    method: "GET",
    headers: { Authorization: `Bearer ${guardianToken}` },
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as WsTicketResponse;
}

// --- Golden Hour Triage & Vietnamese Neural TTS ----------------------------

export async function createGoldenHourDossier(
  payload: GoldenHourDossierRequest,
  auth?: BorrowerAuthOptions
): Promise<GoldenHourDossierResponse> {
  return requestBorrowerJson<GoldenHourDossierResponse>({
    method: "POST",
    pathAndQuery: "/api/v1/triage/golden-hour-dossier",
    body: payload,
    auth,
  });
}

export async function downloadGoldenHourPdf(
  payload: GoldenHourDossierRequest,
  auth?: BorrowerAuthOptions
): Promise<Blob> {
  const pathAndQuery = "/api/v1/triage/golden-hour-dossier?format=pdf";
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const bodyBytes = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  bodyBytes.set(encoded);

  const attempt = async (retryOn401: boolean): Promise<Blob> => {
    const authHeaders = await buildBorrowerAuthHeaders({
      method: "POST",
      pathAndQuery,
      bodyBytes,
      auth,
    });
    const res = await fetch(`${getApiBaseUrl()}${pathAndQuery}`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": "application/json",
        Accept: "application/pdf",
      },
      body: bodyBytes,
    });
    if (res.status === 401 && retryOn401 && !auth?.sandboxToken) {
      await ensureRegisteredDevice({
        dailyWageVnd: auth?.dailyWageVnd,
        consents: auth?.consents,
        forceNewKey: true,
      });
      return attempt(false);
    }
    if (!res.ok) throw await parseErrorResponse(res);
    return res.blob();
  };

  return attempt(true);
}

export async function synthesizeVietnameseTts(
  payload: TtsRequest,
  auth?: BorrowerAuthOptions
): Promise<TtsResponse> {
  return requestBorrowerJson<TtsResponse>({
    method: "POST",
    pathAndQuery: "/api/v1/tts/synthesize-vi",
    body: payload,
    auth,
  });
}

// --- Journey UX BFF (Phase U1: Bootstrap, State Sync, 1-Tap Samples & Quick Calc) ---

export async function fetchJourneyBootstrap(): Promise<JourneyBootstrapResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/journey/bootstrap`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as JourneyBootstrapResponse;
}

export async function fetchJourneyState(
  auth?: BorrowerAuthOptions
): Promise<JourneyStateResponse> {
  return requestBorrowerJson<JourneyStateResponse>({
    method: "GET",
    pathAndQuery: "/api/v1/journey/state",
    auth,
  });
}

export async function quickCalculateLoan(
  payload: QuickCalculateRequest
): Promise<VerdictSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/journey/quick-calculate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as VerdictSummary;
}

export async function streamSampleAudit(params: {
  sampleId: string;
  dailyWageVnd?: number;
  callbacks: ContractStreamCallbacks;
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/journey/try-sample/${encodeURIComponent(params.sampleId)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ daily_wage_vnd: params.dailyWageVnd ?? 350_000 }),
      signal: params.signal,
    }
  );
  if (!res.ok) throw await parseErrorResponse(res);
  if (!res.body) {
    throw new ApiClientError({
      status: 502,
      message: friendlyErrorMessage("SERVICE_DEGRADED"),
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatch = (eventName: string, rawJson: string) => {
    if (eventName === "ping") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return;
    }
    switch (eventName) {
      case "audit.sanitized":
        params.callbacks.onSanitized?.(parsed as AuditSanitizedEvent);
        break;
      case "audit.vietqr_decoded":
        params.callbacks.onVietqrDecoded?.(parsed as AuditVietqrDecodedEvent);
        break;
      case "audit.fields_extracted":
        params.callbacks.onFieldsExtracted?.(parsed as AuditFieldsExtractedEvent);
        break;
      case "audit.verdict_computed":
        params.callbacks.onVerdictComputed?.(parsed as AuditVerdictComputedEvent);
        break;
      case "audit.legal_explained":
        params.callbacks.onLegalExplained?.(parsed as AuditLegalExplainedEvent);
        break;
      case "audit.error":
        params.callbacks.onErrorEvent?.(parsed as AuditErrorEvent);
        break;
      default:
        break;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    buffer = consumeSseChunk(buffer, dispatch);
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    consumeSseChunk(`${buffer}\n\n`, dispatch);
  }
}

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
  type StoredDeviceIdentity,
} from "./device-crypto";
import { friendlyErrorMessage } from "./microcopy";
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

/**
 * Đảm bảo thiết bị ẩn danh đã có cặp khóa ECDSA P-256 và `device_id` từ Backend.
 */
export async function ensureRegisteredDevice(options?: {
  dailyWageVnd?: number;
  consents?: ConsentToggles;
  forceNewKey?: boolean;
}): Promise<StoredDeviceIdentity> {
  if (options?.forceNewKey) {
    await clearStoredDeviceIdentity();
  }
  const existing = await getOrCreateDeviceKeyPair();
  if (existing.deviceId && !options?.forceNewKey) {
    return existing;
  }
  if (pendingRegistration && !options?.forceNewKey) {
    return pendingRegistration;
  }

  pendingRegistration = (async () => {
    try {
      const current = await getOrCreateDeviceKeyPair();
      const pow = await solveProofOfWork(current.publicKeySpkiB64, 18, 800);
      const body = {
        public_key_spki_b64: current.publicKeySpkiB64,
        platform_type: "WEB_PWA" as const,
        app_version: APP_VERSION,
        daily_wage_vnd: options?.dailyWageVnd ?? 350_000,
        consents: options?.consents ?? DEFAULT_CONSENTS,
        proof_of_work: pow,
      };
      const res = await fetch(`${getApiBaseUrl()}/api/v1/devices/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 409) {
        // Khóa cũ từng đăng ký nhưng mất response → tạo khóa mới theo spec registration.py
        await clearStoredDeviceIdentity();
        const fresh = await getOrCreateDeviceKeyPair();
        const retryRes = await fetch(`${getApiBaseUrl()}/api/v1/devices/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...body,
            public_key_spki_b64: fresh.publicKeySpkiB64,
            proof_of_work: null,
          }),
        });
        if (!retryRes.ok) throw await parseErrorResponse(retryRes);
        const reg = (await retryRes.json()) as DeviceRegisterResponse;
        return saveRegisteredDeviceId(reg.device_id);
      }
      if (!res.ok) throw await parseErrorResponse(res);
      const reg = (await res.json()) as DeviceRegisterResponse;
      return saveRegisteredDeviceId(reg.device_id);
    } finally {
      pendingRegistration = null;
    }
  })();

  return pendingRegistration;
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

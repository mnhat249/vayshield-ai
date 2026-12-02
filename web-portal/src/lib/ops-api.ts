/**
 * API Client cho Bàn làm việc B2B Fraud Ops (/workspace) và Cổng Webhook (/developers)
 * — Khớp 100% backend/app/api/routes/ops.py & backend/app/api/routes/b2b.py.
 */
import { ApiClientError, getApiBaseUrl } from "./api-client";
import { bytesToHex } from "./device-crypto";
import { friendlyErrorMessage } from "./microcopy";
import type {
  DisbursementShieldRequest,
  DisbursementShieldResponse,
  MuleCluster,
  MuleClusterPage,
  OpsStreamTicketResponse,
  OpsTokenRequest,
  OpsTokenResponse,
  SeverityLevel,
  SimoDossier,
} from "./sse-types";

async function parseOpsError(res: Response): Promise<ApiClientError> {
  try {
    const data = (await res.json()) as {
      error?: { code?: string; message_vi?: string; trace_id?: string };
    };
    return new ApiClientError({
      status: res.status,
      code: data.error?.code,
      traceId: data.error?.trace_id,
      message: friendlyErrorMessage(data.error?.code, data.error?.message_vi),
    });
  } catch {
    return new ApiClientError({
      status: res.status,
      message: friendlyErrorMessage(),
    });
  }
}

export async function loginOpsToken(body: OpsTokenRequest): Promise<OpsTokenResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ops/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await parseOpsError(res);
  return (await res.json()) as OpsTokenResponse;
}

export async function fetchOpsMuleClusters(
  accessToken: string,
  params?: { severity?: SeverityLevel; limit?: number; cursor?: string | null }
): Promise<MuleClusterPage> {
  const query = new URLSearchParams();
  if (params?.severity) query.set("severity", params.severity);
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.cursor) query.set("cursor", params.cursor);
  const qs = query.toString();
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/ops/mule-clusters${qs ? `?${qs}` : ""}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) throw await parseOpsError(res);
  return (await res.json()) as MuleClusterPage;
}

export async function fetchOpsSimoDossier(
  accessToken: string,
  params: { muleNodeId: string; unseal?: boolean }
): Promise<SimoDossier> {
  const query = new URLSearchParams({
    mule_node_id: params.muleNodeId,
    unseal: params.unseal ? "true" : "false",
  });
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ops/simo-dossier?${query.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw await parseOpsError(res);
  return (await res.json()) as SimoDossier;
}

export async function fetchOpsStreamTicket(
  accessToken: string
): Promise<OpsStreamTicketResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ops/stream-ticket`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw await parseOpsError(res);
  return (await res.json()) as OpsStreamTicketResponse;
}

/**
 * Tính HMAC-SHA256 dạng hex chữ thường bằng WebCrypto (khớp partner_hmac.py & blind_index.py).
 */
export async function computeHmacSha256Hex(
  secret: string,
  message: string
): Promise<string> {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(secret);
  const msgBytes = enc.encode(message);
  const keyBuf = new ArrayBuffer(keyBytes.byteLength);
  new Uint8Array(keyBuf).set(keyBytes);
  const msgBuf = new ArrayBuffer(msgBytes.byteLength);
  new Uint8Array(msgBuf).set(msgBytes);

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBuf,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, msgBuf);
  return bytesToHex(new Uint8Array(sig));
}

export async function sendB2bDisbursementShield(params: {
  partnerKey: string;
  partnerSecret: string;
  idempotencyKey: string;
  payload: DisbursementShieldRequest;
  timestampSeconds?: number;
}): Promise<{
  response: DisbursementShieldResponse;
  signatureHeader: string;
  timestamp: number;
}> {
  const ts = params.timestampSeconds ?? Math.floor(Date.now() / 1000);
  const rawBody = JSON.stringify(params.payload);
  const hexSig = await computeHmacSha256Hex(params.partnerSecret, `${ts}.${rawBody}`);
  const signatureHeader = `sha256=${hexSig}`;

  const res = await fetch(`${getApiBaseUrl()}/api/v1/b2b/disbursement-shield`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-VayShield-Partner-Key": params.partnerKey,
      "X-VayShield-Timestamp": String(ts),
      "X-VayShield-Signature": signatureHeader,
      "Idempotency-Key": params.idempotencyKey,
    },
    body: rawBody,
  });
  if (!res.ok) throw await parseOpsError(res);
  return {
    response: (await res.json()) as DisbursementShieldResponse,
    signatureHeader,
    timestamp: ts,
  };
}

/**
 * 3 cụm mẫu mô phỏng gắn nhãn rõ [Dữ liệu Mô phỏng Thực tiễn] (EC-OPS16)
 * — CHỈ dùng khi chuyên viên/giám khảo bấm "Xem trước ngoại tuyến" lúc Backend chưa chạy cục bộ.
 * Khi đã đăng nhập JWT thật, /workspace LUÔN lấy dữ liệu trực tiếp từ GET /api/v1/ops/mule-clusters.
 */
export const OFFLINE_SIMULATED_CLUSTERS: readonly MuleCluster[] = [
  {
    cluster_id: "01945000-0001-7000-8000-000000000001",
    campaign_label: "[Dữ liệu Mô phỏng Thực tiễn] Chiến dịch mạo danh Home Credit thu phí giải ngân",
    impersonated_lender: "Home Credit Việt Nam",
    dominant_scam_trap: "TRAP_1_ADVANCE_FEE",
    severity_level: "CRITICAL_WAVE",
    is_simulated_seed: true,
    first_seen_at: "2026-11-30T08:00:00Z",
    last_seen_at: "2026-12-01T08:30:00Z",
    nodes: [
      {
        node_id: "01945000-0001-7100-8000-000000000101",
        bank_bin: "SANDBOX",
        masked_account_display: "970436-****8812",
        distinct_device_quorum: 7,
        threat_confidence: 0.96,
        simo_dossier_status: "QUORUM_REACHED",
        is_dynamic_va_range: true,
      },
      {
        node_id: "01945000-0001-7100-8000-000000000102",
        bank_bin: "SANDBOX",
        masked_account_display: "970436-****8849",
        distinct_device_quorum: 5,
        threat_confidence: 0.92,
        simo_dossier_status: "QUORUM_REACHED",
        is_dynamic_va_range: true,
      },
      {
        node_id: "01945000-0001-7100-8000-000000000103",
        bank_bin: "SANDBOX",
        masked_account_display: "970422-****4109",
        distinct_device_quorum: 4,
        threat_confidence: 0.88,
        simo_dossier_status: "OBSERVING",
        is_dynamic_va_range: false,
      },
    ],
    links: [
      {
        source_node_id: "01945000-0001-7100-8000-000000000101",
        target_node_id: "01945000-0001-7100-8000-000000000102",
        relation: "SAME_VA_PREFIX",
      },
      {
        source_node_id: "01945000-0001-7100-8000-000000000101",
        target_node_id: "01945000-0001-7100-8000-000000000103",
        relation: "SHARED_SCAM_SCRIPT",
      },
    ],
  },
  {
    cluster_id: "01945000-0002-7000-8000-000000000002",
    campaign_label: "[Dữ liệu Mô phỏng Thực tiễn] Mạng lưới APK vay lậu đòi quyền Danh bạ",
    impersonated_lender: "FE CREDIT",
    dominant_scam_trap: "TRAP_2_SHARK_APK",
    severity_level: "ELEVATED",
    is_simulated_seed: true,
    first_seen_at: "2026-11-29T14:20:00Z",
    last_seen_at: "2026-12-01T07:45:00Z",
    nodes: [
      {
        node_id: "01945000-0002-7100-8000-000000000201",
        bank_bin: "SANDBOX",
        masked_account_display: "970407-****5520",
        distinct_device_quorum: 4,
        threat_confidence: 0.89,
        simo_dossier_status: "QUORUM_REACHED",
        is_dynamic_va_range: false,
      },
      {
        node_id: "01945000-0002-7100-8000-000000000202",
        bank_bin: "SANDBOX",
        masked_account_display: "970415-****9031",
        distinct_device_quorum: 3,
        threat_confidence: 0.84,
        simo_dossier_status: "OBSERVING",
        is_dynamic_va_range: false,
      },
    ],
    links: [
      {
        source_node_id: "01945000-0002-7100-8000-000000000201",
        target_node_id: "01945000-0002-7100-8000-000000000202",
        relation: "SHARED_REPORTER_WAVE",
      },
    ],
  },
  {
    cluster_id: "01945000-0003-7000-8000-000000000003",
    campaign_label: "[Dữ liệu Mô phỏng Thực tiễn] Kịch bản gọi điện hoàn trả giải ngân nhầm (Trap 3)",
    impersonated_lender: "HD SAISON",
    dominant_scam_trap: "TRAP_3_LOAN_RECALL",
    severity_level: "WATCH",
    is_simulated_seed: true,
    first_seen_at: "2026-11-30T19:10:00Z",
    last_seen_at: "2026-12-01T06:15:00Z",
    nodes: [
      {
        node_id: "01945000-0003-7100-8000-000000000301",
        bank_bin: "SANDBOX",
        masked_account_display: "970432-****7714",
        distinct_device_quorum: 2,
        threat_confidence: 0.78,
        simo_dossier_status: "OBSERVING",
        is_dynamic_va_range: false,
      },
    ],
    links: [],
  },
];

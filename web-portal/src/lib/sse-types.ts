/**
 * Kiểu dữ liệu đồng bộ trực tiếp từ contracts/openapi.yaml,
 * contracts/sse-events.schema.json và contracts/ws-protocol.json.
 */
import type { components } from "./api-types";

export type Schema = components["schemas"];

export type VerdictCode = Schema["VerdictCode"];
export type Severity = Schema["Severity"];
export type KernelSignal = Schema["KernelSignal"];
export type CitedClause = Schema["CitedClause"];
export type VerdictSummary = Schema["VerdictSummary"];
export type HsmState = Schema["HsmState"];
export type OntologyAxis = Schema["OntologyAxis"];
export type OntologyAction = Schema["OntologyAction"];
export type AudioCallState = Schema["AudioCallState"];
export type AmountBucketTier = Schema["AmountBucketTier"];
export type TriggerOrigin = Schema["TriggerOrigin"];
export type EscalationReason = Schema["EscalationReason"];
export type EscalationChannel = Schema["EscalationChannel"];
export type RescueCardType = Schema["RescueCardType"];
export type ScamChannel = Schema["ScamChannel"];
export type SandboxEventType = Schema["SandboxEventType"];
export type ConsentToggles = Schema["ConsentToggles"];

export type DeviceRegisterRequest = Schema["DeviceRegisterRequest"];
export type DeviceRegisterResponse = Schema["DeviceRegisterResponse"];
export type DeviceWipeResponse = Schema["DeviceWipeResponse"];
export type RecalculateRequest = Schema["RecalculateRequest"];
export type RecalculateResponse = Schema["RecalculateResponse"];
export type VoiceTermsResponse = Schema["VoiceTermsResponse"];
export type ShieldArmRequest = Schema["ShieldArmRequest"];
export type ShieldArmResponse = Schema["ShieldArmResponse"];
export type EvaluateResponseRequest = Schema["EvaluateResponseRequest"];
export type EvaluateResponseResult = Schema["EvaluateResponseResult"];
export type EscalateRequest = Schema["EscalateRequest"];
export type EscalateResponse = Schema["EscalateResponse"];
export type PairInitRequest = Schema["PairInitRequest"];
export type PairInitResponse = Schema["PairInitResponse"];
export type PairConfirmRequest = Schema["PairConfirmRequest"];
export type PairConfirmResponse = Schema["PairConfirmResponse"];
export type WebPushSubscription = Schema["WebPushSubscription"];
export type SendRescueCardRequest = Schema["SendRescueCardRequest"];
export type SendRescueCardResponse = Schema["SendRescueCardResponse"];
export type GoldenHourDossierRequest = Schema["GoldenHourDossierRequest"];
export type GoldenHourDossierResponse = Schema["GoldenHourDossierResponse"];
export type TtsRequest = Schema["TtsRequest"];
export type TtsResponse = Schema["TtsResponse"];
export type SandboxSessionCreateResponse = Schema["SandboxSessionCreateResponse"];
export type SimulateEventRequest = Schema["SimulateEventRequest"];
export type SimulateEventResponse = Schema["SimulateEventResponse"];
export type WsTicketResponse = Schema["WsTicketResponse"];
export type ErrorCode = Schema["ErrorCode"];

// --- Journey UX BFF schemas (Phase U1) -------------------------------------
export type QuickSampleCard = Schema["QuickSampleCard"];
export type ActiveShieldSnapshot = Schema["ActiveShieldSnapshot"];
export type LinkedGuardianSnapshot = Schema["LinkedGuardianSnapshot"];
export type JourneyBootstrapResponse = Schema["JourneyBootstrapResponse"];
export type JourneyStateResponse = Schema["JourneyStateResponse"];
export type QuickCalculateRequest = Schema["QuickCalculateRequest"];
export type TrySampleRequest = Schema["TrySampleRequest"];

// --- B2B & Fraud Ops schemas (contracts/openapi.yaml) -----------------------
export type SeverityLevel = Schema["SeverityLevel"];
export type ScamTrap = Schema["ScamTrap"];
export type SimoDossierStatus = Schema["SimoDossierStatus"];
export type EvidenceChannel = Schema["EvidenceChannel"];
export type MuleNode = Schema["MuleNode"];
export type MuleLink = Schema["MuleLink"];
export type MuleCluster = Schema["MuleCluster"];
export type MuleClusterPage = Schema["MuleClusterPage"];
export type DossierEvidence = Schema["DossierEvidence"];
export type SimoDossier = Schema["SimoDossier"];
export type OpsStreamTicketResponse = Schema["OpsStreamTicketResponse"];
export type OpsTokenRequest = Schema["OpsTokenRequest"];
export type OpsTokenResponse = Schema["OpsTokenResponse"];
export type LoanProductType = Schema["LoanProductType"];
export type DisbursementShieldRequest = Schema["DisbursementShieldRequest"];
export type DisbursementShieldResponse = Schema["DisbursementShieldResponse"];

export interface OpsThreatSignalEvent {
  signal_id: string;
  kind: "MULE_REPORTED" | "QUORUM_REACHED" | "CLUSTER_ESCALATED" | "B2B_SHIELD_ARMED";
  cluster_id: string | null;
  mule_node_id: string | null;
  bank_bin: string | null;
  masked_account_display: string | null;
  severity_level: SeverityLevel;
  occurred_at: string;
  summary_vi: string;
}

// --- SSE contract: contracts/sse-events.schema.json -------------------------

export type FallbackMode = "MANUAL_3_FIELD_FORM" | "RETAKE_PHOTO" | "VOICE_TERMS";

export interface AuditSanitizedEvent {
  audit_id: string;
  image_count: number;
  blur_ok: boolean;
  elapsed_ms: number;
}

export interface AuditVietqrDecodedEvent {
  found: boolean;
  bank_bin: string | null;
  masked_account: string | null;
  mule_quorum_hit: boolean;
  preset_amount_vnd: number | null;
}

export interface AuditFieldsExtractedEvent {
  claimed_lender: string | null;
  nominal_principal_vnd: number | null;
  net_disbursed_vnd: number | null;
  upfront_fee_demanded: boolean;
  upfront_fee_amount_vnd: number | null;
  upfront_reason: string | null;
  confidence: number;
  /** B3/T07: tổng mọi kỳ trả (đồng). Tuỳ chọn — backend cũ không gửi; null = không biết. */
  total_repayment_vnd?: number | null;
  /** B3/T07: số ngày của toàn khoản vay (≥ 1). Tuỳ chọn; null = không biết. */
  tenure_days?: number | null;
}

export interface AuditVerdictComputedEvent {
  verdict_code: VerdictCode;
  severity: Severity;
  kernel_signal: KernelSignal | null;
  apr_vn_365: number | null;
  apr_min_bound: number | null;
  apr_max_bound: number | null;
  ear_xirr: number | null;
  lost_workdays: number | null;
  official_hotline_verify: string | null;
  contradictions: string[];
}

export interface AuditLegalExplainedEvent {
  headline_vi: string;
  tts_voice_script: string;
  cited_clauses: CitedClause[];
}

export interface AuditErrorEvent {
  code: ErrorCode;
  message_vi: string;
  trace_id: string;
  retryable: boolean;
  fallback: FallbackMode | null;
}

// --- WebSocket contract: contracts/ws-protocol.json -------------------------

export interface WsFrame<TType extends string, TPayload> {
  type: TType;
  frame_id: string;
  sent_at: string;
  payload: TPayload;
}

export interface ServerHelloPayload {
  connection_id: string;
  role: "BORROWER" | "GUARDIAN";
  heartbeat_interval_s: number;
  ack_timeout_s: number;
}

export interface EmergencyAlertPayload {
  escalation_id: string;
  borrower_display_label: string | null;
  hsm_state: HsmState;
  detected_axes: OntologyAxis[];
  headline_vi: string;
  body_vi: string;
  raised_at: string;
  require_ack: true;
}

export interface EscalationAcknowledgedPayload {
  escalation_id: string;
  guardian_alias: string;
  ack_latency_ms: number;
  message_vi: string;
}

export interface EscalationFallbackPayload {
  escalation_id: string;
  channel: EscalationChannel;
  reason: "ACK_TIMEOUT" | "PUSH_EXPIRED_410" | "NO_LIVE_SOCKET";
  message_vi: string;
}

export interface RescueCardDeliveredPayload {
  rescue_card_id: string;
  escalation_id: string | null;
  card_type: RescueCardType;
  guardian_alias: string;
  message_vi: string;
  tts_script_vi: string;
}

export interface AlertDigestPayload {
  stale_alert_count: number;
  oldest_raised_at: string | null;
  summary_vi: string;
}

export interface ServerErrorPayload {
  code: string;
  message_vi: string;
}

export interface ServerPingPayload {
  server_ts_ms: number;
}

export type GuardianServerFrame =
  | WsFrame<"SERVER_HELLO", ServerHelloPayload>
  | WsFrame<"EVENT_EMERGENCY_ALERT", EmergencyAlertPayload>
  | WsFrame<"EVENT_ESCALATION_ACKNOWLEDGED", EscalationAcknowledgedPayload>
  | WsFrame<"EVENT_ESCALATION_FALLBACK", EscalationFallbackPayload>
  | WsFrame<"EVENT_RESCUE_CARD", RescueCardDeliveredPayload>
  | WsFrame<"EVENT_ALERT_DIGEST", AlertDigestPayload>
  | WsFrame<"SERVER_PING", ServerPingPayload>
  | WsFrame<"SERVER_ERROR", ServerErrorPayload>;

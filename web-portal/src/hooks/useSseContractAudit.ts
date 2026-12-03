"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ApiClientError,
  quickCalculateLoan,
  recalculateAudit,
  streamContractAudit,
  streamSampleAudit,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import { sanitizeContractImages, type SanitizeNotice } from "@/lib/image-sanitizer";
import { friendlyErrorMessage } from "@/lib/microcopy";
import type {
  AuditErrorEvent,
  AuditFieldsExtractedEvent,
  AuditLegalExplainedEvent,
  AuditSanitizedEvent,
  AuditVerdictComputedEvent,
  AuditVietqrDecodedEvent,
  QuickCalculateRequest,
  RecalculateRequest,
  VerdictSummary,
} from "@/lib/sse-types";

/** Thông báo đời thường cho người vay khi ảnh được xử lý đặc biệt (File 5 §3.2). */
const SANITIZE_NOTICE_COPY: Record<SanitizeNotice, string> = {
  long_scroll_split: "Ảnh chụp cuộn dài đã được tự chia thành nhiều trang để trợ lý đọc rõ chữ.",
  long_scroll_unreadable:
    "Ảnh rất dài nên chữ có thể nhỏ — nếu kết quả thiếu số, hãy chụp thành 2–4 ảnh riêng.",
  heic_failed: "Không mở được ảnh iPhone (HEIC) này — hãy chụp màn hình ảnh đó rồi gửi lại.",
};

function notifySanitize(notice: SanitizeNotice) {
  toast.info(SANITIZE_NOTICE_COPY[notice], { id: `sanitize-${notice}` });
}

export type AuditPhaseStatus = "idle" | "sanitizing" | "streaming" | "done" | "error";

export interface CompletedAuditResult {
  auditId: string;
  sanitized: AuditSanitizedEvent | null;
  vietqr: AuditVietqrDecodedEvent | null;
  fields: AuditFieldsExtractedEvent | null;
  verdict: VerdictSummary;
  recalculated?: boolean;
  computedInMs?: number;
}

export interface ContractAuditState {
  status: AuditPhaseStatus;
  completedStepCount: number; // 0..5 khớp SCAN_PHASE_STEPS
  auditId: string | null;
  sanitized: AuditSanitizedEvent | null;
  vietqr: AuditVietqrDecodedEvent | null;
  fields: AuditFieldsExtractedEvent | null;
  verdictComputed: AuditVerdictComputedEvent | null;
  legalExplained: AuditLegalExplainedEvent | null;
  result: CompletedAuditResult | null;
  errorMessage: string | null;
  errorFallback: AuditErrorEvent["fallback"];
  isRecalculating: boolean;
}

const INITIAL_STATE: ContractAuditState = {
  status: "idle",
  completedStepCount: 0,
  auditId: null,
  sanitized: null,
  vietqr: null,
  fields: null,
  verdictComputed: null,
  legalExplained: null,
  result: null,
  errorMessage: null,
  errorFallback: null,
  isRecalculating: false,
};

export function useSseContractAudit(auth: BorrowerAuthOptions) {
  const [state, setState] = useState<ContractAuditState>(INITIAL_STATE);
  const abortRef = useRef<AbortController | null>(null);
  const lastFilesRef = useRef<File[]>([]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState(INITIAL_STATE);
  }, []);

  const runAudit = useCallback(
    async (
      rawFiles: File[],
      options?: {
        captureSource?: "SCREENSHOT" | "CAMERA" | "SHARE_INTENT" | "GALLERY" | "SANDBOX_SAMPLE";
        sandboxSampleId?: string | null;
      }
    ) => {
      if (rawFiles.length === 0) return;
      lastFilesRef.current = rawFiles;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState({
        ...INITIAL_STATE,
        status: "sanitizing",
        completedStepCount: 0,
      });

      try {
        const sanitizedFiles = await sanitizeContractImages(rawFiles, notifySanitize);
        if (controller.signal.aborted) return;

        setState((prev) => ({ ...prev, status: "streaming" }));

        let currentAuditId: string | null = null;
        let currentSanitized: AuditSanitizedEvent | null = null;
        let currentVietqr: AuditVietqrDecodedEvent | null = null;
        let currentFields: AuditFieldsExtractedEvent | null = null;
        let currentVerdict: AuditVerdictComputedEvent | null = null;
        let hadStreamError = false;

        await streamContractAudit({
          images: sanitizedFiles,
          captureSource: options?.captureSource ?? "GALLERY",
          sandboxSampleId: options?.sandboxSampleId ?? null,
          auth,
          signal: controller.signal,
          callbacks: {
            onSanitized: (data) => {
              currentAuditId = data.audit_id;
              currentSanitized = data;
              setState((prev) => ({
                ...prev,
                auditId: data.audit_id,
                sanitized: data,
                completedStepCount: Math.max(prev.completedStepCount, 1),
              }));
            },
            onVietqrDecoded: (data) => {
              currentVietqr = data;
              setState((prev) => ({
                ...prev,
                vietqr: data,
                completedStepCount: Math.max(prev.completedStepCount, 2),
              }));
            },
            onFieldsExtracted: (data) => {
              currentFields = data;
              setState((prev) => ({
                ...prev,
                fields: data,
                completedStepCount: Math.max(prev.completedStepCount, 3),
              }));
            },
            onVerdictComputed: (data) => {
              currentVerdict = data;
              setState((prev) => ({
                ...prev,
                verdictComputed: data,
                completedStepCount: Math.max(prev.completedStepCount, 4),
              }));
            },
            onLegalExplained: (data) => {
              const summary: VerdictSummary = {
                verdict_code: currentVerdict?.verdict_code ?? "V_AMBER_INCOMPLETE_DOC",
                severity: currentVerdict?.severity ?? "AMBER",
                kernel_signal: currentVerdict?.kernel_signal ?? null,
                apr_vn_365: currentVerdict?.apr_vn_365 ?? null,
                apr_min_bound: currentVerdict?.apr_min_bound ?? null,
                apr_max_bound: currentVerdict?.apr_max_bound ?? null,
                ear_xirr: currentVerdict?.ear_xirr ?? null,
                lost_workdays: currentVerdict?.lost_workdays ?? null,
                official_hotline_verify: currentVerdict?.official_hotline_verify ?? null,
                contradictions: currentVerdict?.contradictions ?? [],
                headline_vi: data.headline_vi,
                tts_voice_script: data.tts_voice_script,
                cited_clauses: data.cited_clauses ?? [],
              };
              setState((prev) => ({
                ...prev,
                status: "done",
                completedStepCount: 5,
                legalExplained: data,
                result: {
                  auditId: currentAuditId ?? "",
                  sanitized: currentSanitized,
                  vietqr: currentVietqr,
                  fields: currentFields,
                  verdict: summary,
                },
              }));
            },
            onErrorEvent: (err) => {
              hadStreamError = true;
              setState((prev) => ({
                ...prev,
                status: "error",
                errorMessage: err.message_vi || friendlyErrorMessage(err.code),
                errorFallback: err.fallback ?? "MANUAL_3_FIELD_FORM",
              }));
            },
          },
        });

        // Nếu luồng kết thúc mà không nhận được pha 5 lẫn lỗi tường minh
        if (!hadStreamError && !controller.signal.aborted) {
          setState((prev) => {
            if (prev.status === "done" || prev.status === "error") return prev;
            return {
              ...prev,
              status: "error",
              errorMessage: friendlyErrorMessage("SERVICE_DEGRADED"),
              errorFallback: "MANUAL_3_FIELD_FORM",
            };
          });
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof ApiClientError
            ? err.message
            : friendlyErrorMessage("SERVICE_DEGRADED");
        setState((prev) => ({
          ...prev,
          status: "error",
          errorMessage: message,
          errorFallback: "MANUAL_3_FIELD_FORM",
        }));
      }
    },
    [auth]
  );

  const retryLast = useCallback(async () => {
    if (lastFilesRef.current.length > 0) {
      await runAudit(lastFilesRef.current);
    }
  }, [runAudit]);

  const setVoiceResult = useCallback((auditId: string, verdict: VerdictSummary) => {
    setState({
      ...INITIAL_STATE,
      status: "done",
      completedStepCount: 5,
      auditId,
      result: {
        auditId,
        sanitized: null,
        vietqr: null,
        fields: null,
        verdict,
      },
    });
  }, []);

  const recalculate = useCallback(
    async (auditId: string, payload: RecalculateRequest) => {
      setState((prev) => ({ ...prev, isRecalculating: true }));
      try {
        const res = await recalculateAudit(auditId, payload, auth);
        setState((prev) => ({
          ...prev,
          status: "done",
          completedStepCount: 5,
          isRecalculating: false,
          errorMessage: null,
          result: {
            auditId: res.audit_id,
            sanitized: prev.sanitized,
            vietqr: prev.vietqr,
            fields: prev.fields,
            verdict: res.verdict,
            recalculated: true,
            computedInMs: res.computed_in_ms,
          },
        }));
        return res;
      } catch (err) {
        const msg =
          err instanceof ApiClientError ? err.message : friendlyErrorMessage();
        setState((prev) => ({
          ...prev,
          isRecalculating: false,
          errorMessage: msg,
        }));
        throw err;
      }
    },
    [auth]
  );

  const runSample = useCallback(
    async (sampleId: string, dailyWageVnd?: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState({
        ...INITIAL_STATE,
        status: "streaming",
        completedStepCount: 0,
      });

      let currentAuditId: string | null = null;
      let currentSanitized: AuditSanitizedEvent | null = null;
      let currentVietqr: AuditVietqrDecodedEvent | null = null;
      let currentFields: AuditFieldsExtractedEvent | null = null;
      let currentVerdict: AuditVerdictComputedEvent | null = null;

      try {
        await streamSampleAudit({
          sampleId,
          dailyWageVnd: dailyWageVnd ?? auth.dailyWageVnd ?? 350_000,
          signal: controller.signal,
          callbacks: {
            onSanitized: (data) => {
              currentAuditId = data.audit_id;
              currentSanitized = data;
              setState((prev) => ({
                ...prev,
                auditId: data.audit_id,
                sanitized: data,
                completedStepCount: Math.max(prev.completedStepCount, 1),
              }));
            },
            onVietqrDecoded: (data) => {
              currentVietqr = data;
              setState((prev) => ({
                ...prev,
                vietqr: data,
                completedStepCount: Math.max(prev.completedStepCount, 2),
              }));
            },
            onFieldsExtracted: (data) => {
              currentFields = data;
              setState((prev) => ({
                ...prev,
                fields: data,
                completedStepCount: Math.max(prev.completedStepCount, 3),
              }));
            },
            onVerdictComputed: (data) => {
              currentVerdict = data;
              setState((prev) => ({
                ...prev,
                verdictComputed: data,
                completedStepCount: Math.max(prev.completedStepCount, 4),
              }));
            },
            onLegalExplained: (data) => {
              const summary: VerdictSummary = {
                verdict_code: currentVerdict?.verdict_code ?? "V_AMBER_INCOMPLETE_DOC",
                severity: currentVerdict?.severity ?? "AMBER",
                kernel_signal: currentVerdict?.kernel_signal ?? null,
                apr_vn_365: currentVerdict?.apr_vn_365 ?? null,
                apr_min_bound: currentVerdict?.apr_min_bound ?? null,
                apr_max_bound: currentVerdict?.apr_max_bound ?? null,
                ear_xirr: currentVerdict?.ear_xirr ?? null,
                lost_workdays: currentVerdict?.lost_workdays ?? null,
                official_hotline_verify: currentVerdict?.official_hotline_verify ?? null,
                contradictions: currentVerdict?.contradictions ?? [],
                headline_vi: data.headline_vi,
                tts_voice_script: data.tts_voice_script,
                cited_clauses: data.cited_clauses ?? [],
              };
              setState((prev) => ({
                ...prev,
                status: "done",
                completedStepCount: 5,
                legalExplained: data,
                result: {
                  auditId: currentAuditId ?? "",
                  sanitized: currentSanitized,
                  vietqr: currentVietqr,
                  fields: currentFields,
                  verdict: summary,
                },
              }));
            },
            onErrorEvent: (err) => {
              setState((prev) => ({
                ...prev,
                status: "error",
                errorMessage: err.message_vi || friendlyErrorMessage(err.code),
                errorFallback: err.fallback ?? "MANUAL_3_FIELD_FORM",
              }));
            },
          },
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof ApiClientError
            ? err.message
            : friendlyErrorMessage("SERVICE_DEGRADED");
        setState((prev) => ({
          ...prev,
          status: "error",
          errorMessage: message,
          errorFallback: "MANUAL_3_FIELD_FORM",
        }));
      }
    },
    [auth.dailyWageVnd]
  );

  const runQuickCalculate = useCallback(async (payload: QuickCalculateRequest) => {
    setState((prev) => ({ ...prev, isRecalculating: true, errorMessage: null }));
    try {
      const started = performance.now();
      const summary = await quickCalculateLoan(payload);
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      setState((prev) => ({
        ...prev,
        status: "done",
        completedStepCount: 5,
        isRecalculating: false,
        errorMessage: null,
        fields: {
          claimed_lender: payload.claimed_lender_name ?? prev.fields?.claimed_lender ?? null,
          nominal_principal_vnd: payload.nominal_principal_vnd,
          net_disbursed_vnd: payload.net_disbursed_vnd,
          upfront_fee_demanded: Boolean(payload.upfront_fee_demanded),
          upfront_fee_amount_vnd: payload.upfront_fee_amount_vnd ?? null,
          upfront_reason: prev.fields?.upfront_reason ?? null,
          confidence: 1,
        },
        result: {
          auditId: prev.auditId ?? "quick-calc",
          sanitized: prev.sanitized,
          vietqr: prev.vietqr,
          fields: {
            claimed_lender: payload.claimed_lender_name ?? prev.fields?.claimed_lender ?? null,
            nominal_principal_vnd: payload.nominal_principal_vnd,
            net_disbursed_vnd: payload.net_disbursed_vnd,
            upfront_fee_demanded: Boolean(payload.upfront_fee_demanded),
            upfront_fee_amount_vnd: payload.upfront_fee_amount_vnd ?? null,
            upfront_reason: prev.fields?.upfront_reason ?? null,
            confidence: 1,
          },
          verdict: summary,
          recalculated: true,
          computedInMs: elapsed,
        },
      }));
      return summary;
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : friendlyErrorMessage();
      setState((prev) => ({
        ...prev,
        isRecalculating: false,
        errorMessage: msg,
      }));
      throw err;
    }
  }, []);

  return {
    state,
    runAudit,
    runSample,
    runQuickCalculate,
    retryLast,
    recalculate,
    setVoiceResult,
    reset,
    hasLastFiles: lastFilesRef.current.length > 0,
  };
}

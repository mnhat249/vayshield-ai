"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NumericFormat } from "react-number-format";
import { ArrowRight, CaretRight, CircleNotch, Microphone, Warning } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FileDropzonePro } from "@/components/craft/file-dropzone-pro";
import { VoiceTermsDrawer } from "@/components/v0-blocks/voice-terms-drawer";
import { useJourneyBootstrap } from "@/hooks/useJourneyBootstrap";
import { useSseContractAudit } from "@/hooks/useSseContractAudit";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import type { BorrowerAuthOptions } from "@/lib/api-client";
import { formatDaysToVietnamese, vndToVietnameseWords } from "@/lib/vnd-words";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";
import { SseTimeline } from "./sse-timeline";
import { VerdictReceiptCard } from "./verdict-receipt-card";

type InputMode = "photo" | "manual";

type QuickPayload = Parameters<ReturnType<typeof useSseContractAudit>["runQuickCalculate"]>[0];
type LastAction =
  | { kind: "photo" }
  | { kind: "sample"; id: string }
  | { kind: "manual"; payload: QuickPayload };

const MAX_UPFRONT_FEE_VND = 1_000_000_000; // contracts/openapi.yaml: upfront_fee_amount_vnd.maximum

/**
 * Màn hình chính (/): công cụ kiểm tra hợp đồng là trọng tâm,
 * kèm lối vào cấp cứu, ví dụ mẫu và nhập nhanh số liệu.
 */
export function AuditWorkbench({
  onAuditCompleted,
}: {
  onAuditCompleted?: (done: boolean) => void;
}) {
  const bootstrap = useJourneyBootstrap();
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const auth: BorrowerAuthOptions = { dailyWageVnd, consents };

  const {
    state,
    runAudit,
    runSample,
    runQuickCalculate,
    retryLast,
    recalculate,
    setVoiceResult,
    reset,
  } = useSseContractAudit(auth);
  const { speak, stop, isSpeaking } = useVietnameseVoice(auth);

  const [inputMode, setInputMode] = useState<InputMode>("photo");
  const [files, setFiles] = useState<File[]>([]);
  const [voiceOpen, setVoiceOpen] = useState(false);

  // Form nhập nhanh 3 con số cho người chưa có ảnh
  const [manualNominal, setManualNominal] = useState<number>(10_000_000);
  const [manualNet, setManualNet] = useState<number>(6_500_000);
  const [manualRepay, setManualRepay] = useState<number>(10_800_000);
  const [manualDays, setManualDays] = useState<number>(14);
  const [manualUpfront, setManualUpfront] = useState(false);
  // Số tiền phí ứng trước do người dùng nhập (đồng, số nguyên); undefined = để trống
  const [manualUpfrontAmount, setManualUpfrontAmount] = useState<number | undefined>(undefined);
  const [upfrontError, setUpfrontError] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<LastAction | null>(null);
  // audit_id thật (đã phát ở pha 1 SSE) giữ lại sau audit.error để form 3 ô gọi
  // POST /api/v1/audits/{audit_id}/recalculate theo contract SSE (Tầng 4 fallback).
  const [recoveryAuditId, setRecoveryAuditId] = useState<string | null>(null);
  const [busyNote, setBusyNote] = useState("Đang xử lý… không cần bấm lại.");

  // Khoá chống bấm đúp: ref chặn ngay lập tức, state để render nút disabled
  const busyRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const isRunning = state.status === "sanitizing" || state.status === "streaming";
  const busy = submitting || isRunning;

  const isDone = state.status === "done" && Boolean(state.result);

  // Chỉ báo "đã kiểm tra" khi pha cuối done thành công; lỗi thì không báo true
  useEffect(() => {
    if (state.status === "done" && state.result) onAuditCompleted?.(true);
  }, [state.status, state.result, onAuditCompleted]);

  const guarded = useCallback(async (note: string, task: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyNote(note);
    setSubmitting(true);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  }, []);

  const handleRunPhotoAudit = async () => {
    if (files.length === 0) {
      toast.info("Bạn hãy chọn ít nhất 1 ảnh hợp đồng, hoặc bấm thử 1 trong 3 mẫu bên dưới nhé.");
      return;
    }
    setLastAction({ kind: "photo" });
    setRecoveryAuditId(null);
    await guarded("Đang đọc ảnh… không cần bấm lại.", () =>
      runAudit(files, { captureSource: "GALLERY" })
    );
  };

  const handleRunSample = async (sampleId: string) => {
    setLastAction({ kind: "sample", id: sampleId });
    setRecoveryAuditId(null);
    await guarded("Đang chạy ví dụ… không cần bấm lại.", () =>
      runSample(sampleId, dailyWageVnd)
    );
  };

  const runManual = async (payload: QuickPayload) => {
    setLastAction({ kind: "manual", payload });
    setManualError(null);
    await guarded("Đang tính… không cần bấm lại.", async () => {
      try {
        if (recoveryAuditId) {
          const auditId = recoveryAuditId;
          try {
            await recalculate(auditId, {
              nominal_principal_vnd: payload.nominal_principal_vnd,
              net_disbursed_vnd: payload.net_disbursed_vnd,
              total_repayment_vnd: payload.total_repayment_vnd,
              tenure_days: payload.tenure_days,
              deducted_fees_vnd: Math.max(
                0,
                payload.nominal_principal_vnd - payload.net_disbursed_vnd
              ),
              upfront_fee_amount_vnd: payload.upfront_fee_amount_vnd ?? 0,
            });
            setRecoveryAuditId(null);
            return;
          } catch {
            // audit_id không còn dùng được (hết hạn/không thuộc thiết bị): rơi về quick-calculate 0-LLM
            setRecoveryAuditId(null);
          }
        }
        await runQuickCalculate(payload);
      } catch {
        setManualError("Chưa tính được lúc này. Số bạn nhập vẫn còn nguyên, hãy thử lại sau giây lát nhé.");
      }
    });
  };

  const handleRetry = async () => {
    if (!lastAction) return;
    if (lastAction.kind === "photo") {
      await guarded("Đang đọc ảnh… không cần bấm lại.", () => retryLast());
    } else if (lastAction.kind === "sample") {
      await guarded("Đang chạy ví dụ… không cần bấm lại.", () =>
        runSample(lastAction.id, dailyWageVnd)
      );
    } else {
      await runManual(lastAction.payload);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    if (manualNet <= 0 || manualRepay <= 0 || manualDays <= 0) {
      toast.error("Vui lòng nhập đủ 3 con số lớn hơn 0.");
      return;
    }
    if (manualUpfront && (!manualUpfrontAmount || manualUpfrontAmount <= 0)) {
      setUpfrontError("Hãy nhập số tiền phí bên cho vay đòi chuyển trước (lớn hơn 0).");
      return;
    }
    if (manualUpfront && (manualUpfrontAmount ?? 0) > MAX_UPFRONT_FEE_VND) {
      setUpfrontError("Số tiền phí vượt mức tối đa 1.000.000.000 đồng. Hãy kiểm tra lại số 0.");
      return;
    }
    setUpfrontError(null);
    await runManual({
        nominal_principal_vnd: Math.max(manualNominal, manualNet),
        net_disbursed_vnd: manualNet,
        total_repayment_vnd: manualRepay,
        tenure_days: manualDays,
        daily_wage_vnd: dailyWageVnd,
        upfront_fee_demanded: manualUpfront,
        upfront_fee_amount_vnd: manualUpfront ? Math.trunc(manualUpfrontAmount ?? 0) : null,
    });
  };

  const handleResetAll = () => {
    reset();
    setRecoveryAuditId(null);
    setFiles([]);
    onAuditCompleted?.(false);
  };

  const toneBadge = (tone: string) =>
    tone === "red" ? "danger" : tone === "green" ? "safe" : "caution";
  const toneText = (tone: string) =>
    tone === "red" ? "text-danger" : tone === "green" ? "text-safe" : "text-caution";

  const manualFields = [
    {
      id: "manual-nominal",
      label: "Số tiền ghi trên hợp đồng (VND)",
      value: manualNominal,
      set: setManualNominal,
      hint: vndToVietnameseWords(manualNominal),
    },
    {
      id: "manual-net",
      label: "Số tiền bạn thực nhận (VND)",
      value: manualNet,
      set: setManualNet,
      hint: vndToVietnameseWords(manualNet),
    },
    {
      id: "manual-repay",
      label: "Tổng tiền phải trả, gốc và lãi (VND)",
      value: manualRepay,
      set: setManualRepay,
      hint: vndToVietnameseWords(manualRepay),
    },
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      {(state.status === "sanitizing" || state.status === "streaming") && (
        <SseTimeline completedStepCount={state.completedStepCount} status={state.status} />
      )}

      {isDone && state.result && (
        <VerdictReceiptCard
          result={state.result}
          isRecalculating={state.isRecalculating}
          isSpeaking={isSpeaking}
          onSpeak={speak}
          onStopSpeak={stop}
          onRecalculate={recalculate}
          onQuickCalculate={runQuickCalculate}
          onReset={handleResetAll}
        />
      )}

      {/* Lỗi luôn có lối thoát 1 chạm */}
      {state.status === "error" && (
        <Alert variant="caution" className="space-y-3 px-4 py-4">
          <Warning size={16} weight="regular" />
          <AlertTitle className="type-heading">Ảnh khó đọc hoặc kết nối đang bận</AlertTitle>
          <AlertDescription className="text-foreground/85">
            {state.errorMessage ||
              "Bạn không cần chờ: nhập số tiền vay, thực nhận và phải trả, VayShield tính ngay."}
            {lastAction
              ? " Bấm Thử lại, hoặc bấm Nhập số tiền thay thế để tự điền 3 ô số."
              : " Bấm Nhập số tiền thay thế để tự điền 3 ô số."}
          </AlertDescription>
          <div className="col-span-2 flex flex-wrap gap-2 pt-1">
            {lastAction && (
              <Button onClick={() => void handleRetry()} disabled={busy}>
                Thử lại
              </Button>
            )}
            <Button
              variant={lastAction ? "outline" : "default"}
              onClick={() => {
                // Chỉ audit ảnh có audit_id thật trên server mới được recalculate (mẫu 1 chạm thì không).
                setRecoveryAuditId(
                  lastAction?.kind === "photo" && state.sanitized?.blur_ok !== false
                    ? state.auditId
                    : null
                );
                reset();
                setInputMode("manual");
              }}
            >
              Nhập số tiền thay thế
            </Button>
            <Button variant="outline" onClick={handleResetAll}>
              Chọn ảnh khác
            </Button>
          </div>
        </Alert>
      )}

      {state.status === "idle" && (
        <>
          <section className="space-y-3">
            <h1 className="type-display text-foreground">Kiểm tra hợp đồng vay trước khi ký</h1>
            <p className="max-w-prose text-base text-muted-foreground">
              VayShield tính lãi thật theo luật Việt Nam, phát hiện phí ẩn và bẫy thu phí trước khi
              bạn chuyển tiền.
            </p>
          </section>

          <Link
            href="/triage"
            className="flex items-center justify-between gap-3 rounded-md border-l-4 border-l-danger bg-danger-soft px-4 py-3 text-sm"
          >
            <span className="text-foreground">
              Đã lỡ chuyển tiền cho bên cho vay?{" "}
              <span className="font-medium text-danger">Mở cấp cứu 60 phút</span>
            </span>
            <ArrowRight size={16} weight="regular" className="shrink-0 text-danger" />
          </Link>

          <Card id="audit-input-card">
            <Tabs
              value={inputMode}
              onValueChange={(v) => setInputMode(v as InputMode)}
              className="gap-4 px-(--card-spacing)"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="photo">Ảnh hợp đồng</TabsTrigger>
                  <TabsTrigger value="manual">Nhập số tiền</TabsTrigger>
                </TabsList>
                <Button variant="ghost" onClick={() => setVoiceOpen(true)}>
                  <Microphone size={16} weight="regular" />
                  Dùng giọng nói
                </Button>
              </div>

              <TabsContent value="photo" className="space-y-4">
                <FileDropzonePro files={files} onFilesChange={setFiles} />
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => void handleRunPhotoAudit()}
                  disabled={files.length === 0 || busy}
                  aria-describedby={busy ? "audit-busy-note" : undefined}
                >
                  {busy && <CircleNotch size={16} weight="regular" className="animate-spin" />}
                  {busy
                    ? "Đang đọc ảnh…"
                    : files.length > 0
                      ? "Kiểm tra hợp đồng"
                      : "Chọn ảnh để kiểm tra"}
                </Button>
              </TabsContent>

              <TabsContent value="manual">
                <form onSubmit={handleManualSubmit} className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Không cần ảnh. Điền các số bên cho vay đã nói với bạn để biết lãi suất thật.
                  </p>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {manualFields.map((f) => (
                      <div key={f.id} className="space-y-1.5">
                        <Label htmlFor={f.id}>{f.label}</Label>
                        <NumericFormat
                          id={f.id}
                          customInput={Input}
                          value={f.value}
                          thousandSeparator="."
                          decimalSeparator=","
                          inputMode="numeric"
                          className="tabular-nums"
                          onValueChange={(v) => f.set(v.floatValue ?? 0)}
                        />
                        <p className="text-xs text-muted-foreground">{f.hint}</p>
                      </div>
                    ))}

                    <div className="space-y-1.5">
                      <Label htmlFor="manual-days">Thời hạn trả (ngày)</Label>
                      <NumericFormat
                        id="manual-days"
                        customInput={Input}
                        value={manualDays}
                        decimalScale={0}
                        inputMode="numeric"
                        className="tabular-nums"
                        onValueChange={(v) => setManualDays(v.floatValue ?? 1)}
                      />
                      <p className="text-xs text-muted-foreground">
                        Tương đương {formatDaysToVietnamese(manualDays)}
                      </p>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={manualUpfront}
                      onChange={(e) => setManualUpfront(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    Bên cho vay đòi chuyển phí hoặc cọc trước khi giải ngân
                  </label>

                  {manualUpfront && (
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-upfront-amount">
                        Số tiền phí ứng trước họ đòi chuyển (VND)
                      </Label>
                      <NumericFormat
                        id="manual-upfront-amount"
                        customInput={Input}
                        value={manualUpfrontAmount ?? ""}
                        thousandSeparator="."
                        decimalSeparator=","
                        decimalScale={0}
                        allowNegative={false}
                        inputMode="numeric"
                        className="tabular-nums"
                        aria-invalid={upfrontError ? true : undefined}
                        aria-describedby={upfrontError ? "manual-upfront-error" : undefined}
                        onValueChange={(v) => {
                          setManualUpfrontAmount(v.floatValue);
                          if (upfrontError) setUpfrontError(null);
                        }}
                      />
                      {upfrontError ? (
                        <p id="manual-upfront-error" role="alert" className="text-xs text-danger">
                          {upfrontError}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {vndToVietnameseWords(manualUpfrontAmount ?? 0)}
                        </p>
                      )}
                    </div>
                  )}

                  {manualError && (
                    <p role="alert" className="text-sm text-danger">
                      {manualError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    className="w-full"
                    disabled={busy}
                    aria-describedby={busy ? "audit-busy-note" : undefined}
                  >
                    {busy && <CircleNotch size={16} weight="regular" className="animate-spin" />}
                    {busy ? "Đang tính…" : "Tính lãi thật"}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </Card>

          {busy && (
            <p id="audit-busy-note" role="status" className="text-sm text-muted-foreground">
              {busyNote}
            </p>
          )}

          <section className="space-y-3">
            <h2 className="type-title text-foreground">Chưa có hợp đồng? Thử một ví dụ</h2>
            <Card className="gap-0 py-0">
              <ul className="divide-y divide-border">
                {bootstrap.quick_samples.map((sample) => (
                  <li key={sample.sample_id}>
                    <button
                      type="button"
                      onClick={() => void handleRunSample(sample.sample_id)}
                      disabled={busy}
                      aria-describedby={busy ? "audit-busy-note" : undefined}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-60 sm:px-6"
                    >
                      <Badge variant={toneBadge(sample.tone)} className="shrink-0">
                        {sample.badge_vi}
                      </Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">
                          {sample.title_vi}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {sample.subtitle_vi}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-sm font-medium tabular-nums",
                          toneText(sample.tone)
                        )}
                      >
                        {sample.highlight_metric_vi}
                      </span>
                      <CaretRight size={16} weight="regular" className="shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <p className="text-sm text-muted-foreground">
            Vừa nhận tiền giải ngân?{" "}
            <Link href="/shield" className="font-medium text-primary underline-offset-4 hover:underline">
              Bật Khiên 24h
            </Link>
          </p>
        </>
      )}

      <VoiceTermsDrawer
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        auth={auth}
        onResultReady={(res) => {
          setVoiceResult(res.audit_id, res.verdict, res.normalized_terms);
        }}
      />
    </div>
  );
}

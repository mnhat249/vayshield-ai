"use client";

import { useState } from "react";
import Link from "next/link";
import { NumericFormat } from "react-number-format";
import {
  ArrowCounterClockwise,
  CheckCircle,
  FirstAidKit,
  PencilSimpleLine,
  PhoneCall,
  QrCode,
  ShieldCheck,
  SpeakerHigh,
  Stop,
  WarningOctagon,
  Warning,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { AprComparisonBars, CashflowGapCard } from "@/components/craft/comparison-bars";
import { NumberTicker } from "@/components/craft/number-ticker";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";
import { DebtSpiralChart } from "@/components/craft/debt-spiral-chart";
import { Separator } from "@/components/ui/separator";
import type { CompletedAuditResult } from "@/hooks/useSseContractAudit";
import { DAILY_WAGE_PRESETS, VERDICT_COPY, type TrafficTone } from "@/lib/microcopy";
import type { QuickCalculateRequest, RecalculateRequest } from "@/lib/sse-types";
import { formatDaysToVietnamese, vndToVietnameseWords } from "@/lib/vnd-words";
import { aprPercentFromVerdict } from "./apr-format";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

interface VerdictReceiptCardProps {
  result: CompletedAuditResult;
  isRecalculating: boolean;
  isSpeaking: boolean;
  onSpeak: (text: string, options?: { force?: boolean }) => Promise<void>;
  onStopSpeak: () => void;
  onRecalculate: (auditId: string, payload: RecalculateRequest) => Promise<unknown>;
  onQuickCalculate: (payload: QuickCalculateRequest) => Promise<unknown>;
  onReset: () => void;
}

function toneTheme(tone: TrafficTone) {
  switch (tone) {
    case "red":
      return {
        strip: "border-l-danger",
        badge: "danger" as const,
        accentText: "text-danger",
        Icon: WarningOctagon,
      };
    case "orange":
    case "amber":
      return {
        strip: "border-l-caution",
        badge: "caution" as const,
        accentText: "text-caution",
        Icon: Warning,
      };
    case "green":
      return {
        strip: "border-l-safe",
        badge: "safe" as const,
        accentText: "text-safe",
        Icon: CheckCircle,
      };
  }
}

const inputClass =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:text-sm";

/**
 * Biên lai phán quyết: một thẻ duy nhất, từ trên xuống gồm
 * kết luận, lãi suất thực tế, các con số chính, so sánh với luật,
 * căn cứ pháp lý và bước bảo vệ kế tiếp (không bao giờ là ngõ cụt).
 */
export function VerdictReceiptCard({
  result,
  isRecalculating,
  isSpeaking,
  onSpeak,
  onStopSpeak,
  onRecalculate,
  onQuickCalculate,
  onReset,
}: VerdictReceiptCardProps) {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const setDailyWageVnd = useVayShieldStore((s) => s.setDailyWageVnd);

  const { verdict, fields, vietqr, auditId } = result;
  const copy = VERDICT_COPY[verdict.verdict_code];
  const theme = toneTheme(copy.tone);
  const ToneIcon = theme.Icon;

  const isInfiniteApr =
    verdict.kernel_signal === "INFINITE_APR_ADVANCE_FEE_SCAM" ||
    verdict.verdict_code === "V_RED_ADVANCE_FEE";

  // apr_vn_365 đã là %/năm (backend pct() ×100): KHÔNG nhân thêm.
  const aprPercent = aprPercentFromVerdict(verdict);

  // Quy đổi lại số ngày công tức thì khi người dùng bấm chọn mức ngày công tại chỗ!
  const baseWorkdays = verdict.lost_workdays ?? 0;
  const liveWorkdays =
    baseWorkdays > 0 ? Number(((baseWorkdays * 350_000) / Math.max(50_000, dailyWageVnd)).toFixed(1)) : 0;

  // State sửa 3 ô nhanh: chỉ điền số THẬT đã có (fields_extracted / quick-calc / voice).
  // Số chưa biết để trống và bắt người dùng nhập — không bịa mặc định.
  const [showEditForm, setShowEditForm] = useState(copy.shouldAutoExpandEditStrip);
  const [nominalInput, setNominalInput] = useState<number | undefined>(
    fields?.nominal_principal_vnd ?? undefined
  );
  const [netInput, setNetInput] = useState<number | undefined>(
    fields?.net_disbursed_vnd ?? undefined
  );
  const [repayInput, setRepayInput] = useState<number | undefined>(
    result.terms?.total_repayment_vnd ?? undefined
  );
  const [daysInput, setDaysInput] = useState<number | undefined>(
    result.terms?.tenure_days ?? undefined
  );

  const canRecalculate =
    (netInput ?? 0) > 0 && (repayInput ?? 0) > 0 && (daysInput ?? 0) > 0;

  const handleRecalcSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRecalculate || !netInput || !repayInput || !daysInput) {
      toast.error("Vui lòng nhập số tiền thực nhận, tổng phải trả và số ngày vay lớn hơn 0.");
      return;
    }
    const nominal = Math.max(nominalInput ?? netInput, netInput);
    try {
      // Chỉ audit có thật trên server (ảnh/giọng nói) mới có /recalculate;
      // mẫu 1 chạm và tính nhanh dùng quick-calculate (tránh 404 vô ích).
      const hasServerAudit =
        (result.source === "photo" || result.source === "voice") &&
        Boolean(auditId) &&
        result.sanitized?.blur_ok !== false;
      if (hasServerAudit) {
        try {
          await onRecalculate(auditId, {
            net_disbursed_vnd: netInput,
            total_repayment_vnd: repayInput,
            tenure_days: daysInput,
            nominal_principal_vnd: nominal,
            deducted_fees_vnd: Math.max(0, nominal - netInput),
            upfront_fee_amount_vnd: fields?.upfront_fee_amount_vnd ?? 0,
          });
          toast.success("Đã tính lại lãi thực tế tức thì!");
          return;
        } catch {
          // Rơi êm sang quick-calculate 0-LLM nếu audit không còn dùng được
        }
      }
      await onQuickCalculate({
        nominal_principal_vnd: nominal,
        net_disbursed_vnd: netInput,
        total_repayment_vnd: repayInput,
        tenure_days: daysInput,
        daily_wage_vnd: dailyWageVnd,
        claimed_lender_name: fields?.claimed_lender ?? null,
        upfront_fee_demanded: Boolean(fields?.upfront_fee_demanded),
        upfront_fee_amount_vnd: fields?.upfront_fee_amount_vnd ?? null,
      });
      toast.success("Đã cập nhật lại kết quả tính toán!");
    } catch {
      toast.error("Chưa tính lại được, bạn kiểm tra số tiền thực nhận phải nhỏ hơn hoặc bằng gốc.");
    }
  };

  return (
    <Card className={cn("gap-0 border-l-4 p-0", theme.strip)}>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={theme.badge}>
            <ToneIcon size={14} weight="fill" aria-hidden="true" />
            {copy.badgeLabel}
          </Badge>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (isSpeaking) {
                  onStopSpeak();
                } else {
                  void onSpeak(verdict.tts_voice_script || copy.plainAdvice, { force: true });
                }
              }}
            >
              {isSpeaking ? (
                <>
                  <Stop size={16} aria-hidden="true" />
                  Dừng đọc
                </>
              ) : (
                <>
                  <SpeakerHigh size={16} aria-hidden="true" />
                  Nghe đọc to
                </>
              )}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              <ArrowCounterClockwise size={16} aria-hidden="true" />
              Kiểm tra mới
            </Button>
          </div>
        </div>

        <h2 className="type-heading text-foreground">{copy.plainTitle}</h2>

        <div>
          <p className="text-sm text-muted-foreground">
            Lãi suất thực tế (gồm mọi phí ẩn)
          </p>
          <div className={cn("mt-1 type-figure", theme.accentText)}>
            {isInfiniteApr ? (
              <span>Vô cực (∞)</span>
            ) : aprPercent !== null ? (
              <NumberTicker value={aprPercent} suffix="%" decimals={1} />
            ) : (
              <span className="type-title text-caution">Cần thêm số tiền trả</span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {isInfiniteApr
              ? "Bắt đóng tiền trước khi giải ngân = 100% dấu hiệu lừa đảo."
              : "Quy đổi chuẩn 365 ngày theo dòng tiền thực nhận về tay."}
          </p>
        </div>

        <p className="max-w-prose text-base text-foreground">{copy.plainAdvice}</p>

        {fields?.claimed_lender && (
          <p className="text-sm text-muted-foreground">
            Đơn vị ghi trên giấy tờ:{" "}
            <span className="font-medium text-foreground">{fields.claimed_lender}</span>
            {result.computedInMs ? ` · Tính lại trong ${result.computedInMs}ms` : ""}
          </p>
        )}

        <Separator />

        <div className="space-y-1">
          <CashflowGapCard
            nominalVnd={fields?.nominal_principal_vnd ?? null}
            netDisbursedVnd={fields?.net_disbursed_vnd ?? null}
            upfrontFeeVnd={fields?.upfront_fee_amount_vnd ?? null}
          >
            <div className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-2.5">
              <dt className="text-sm text-muted-foreground">Tiền lãi & phí tương đương</dt>
              <dd className="flex items-baseline justify-end gap-1.5 text-right text-sm font-medium tabular-nums">
                {liveWorkdays > 0 ? (
                  <>
                    <NumberTicker value={liveWorkdays} decimals={1} />
                    <span className="text-muted-foreground">ngày công</span>
                  </>
                ) : (
                  <span className={isInfiniteApr ? "text-danger" : "text-safe"}>
                    {isInfiniteApr ? "Mất trắng phí cọc" : "Nhẹ gánh chi phí"}
                  </span>
                )}
              </dd>
            </div>
          </CashflowGapCard>
          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            <span className="text-xs text-muted-foreground">Ngày công của bạn:</span>
            {DAILY_WAGE_PRESETS.map((preset) => (
              <Button
                key={preset.value}
                type="button"
                size="sm"
                variant={dailyWageVnd === preset.value ? "default" : "outline"}
                onClick={() => setDailyWageVnd(preset.value)}
              >
                {preset.value / 1000}k
              </Button>
            ))}
          </div>
        </div>

        {vietqr?.found && (
          <Alert variant="danger">
            <QrCode size={20} aria-hidden="true" />
            <p className="font-medium text-danger">
              Phát hiện mã QR chuyển khoản tới tài khoản {vietqr.masked_account ?? "cá nhân"}
              {vietqr.mule_quorum_hit ? " — đã bị nhiều người cảnh báo lừa đảo." : ""}
            </p>
            <p className="text-sm text-foreground">
              Tuyệt đối không quét mã QR chuyển khoản vào số tài khoản cá nhân để &ldquo;xác minh&rdquo;
              hay &ldquo;mở khóa khoản vay&rdquo;.
            </p>
          </Alert>
        )}

        {verdict.official_hotline_verify && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">
                Tổng đài chính thức đã đối chiếu NHNN
              </p>
              <p className="type-heading tabular-nums">{verdict.official_hotline_verify}</p>
            </div>
            <a
              href={`tel:${verdict.official_hotline_verify.replace(/\s+/g, "")}`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              <PhoneCall size={20} aria-hidden="true" />
              Gọi kiểm chứng ngay
            </a>
          </div>
        )}

        <Separator />

        <AprComparisonBars realAprPercent={aprPercent} isAdvanceFeeScam={isInfiniteApr} />

        <Accordion>
          <AccordionItem value="debt-spiral">
            <AccordionTrigger>Xem biểu đồ xoáy nợ 30-60-90 ngày</AccordionTrigger>
            <AccordionContent>
              <DebtSpiralChart
                principalVnd={fields?.nominal_principal_vnd ?? null}
                netDisbursedVnd={fields?.net_disbursed_vnd ?? null}
                totalRepaymentVnd={result.terms?.total_repayment_vnd ?? null}
                tenureDays={result.terms?.tenure_days ?? null}
              />
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        <Separator />

        <div className="space-y-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={showEditForm}
            onClick={() => setShowEditForm((v) => !v)}
            className="-ml-3 h-auto min-h-8 whitespace-normal py-1.5 text-left"
          >
            <PencilSimpleLine size={16} aria-hidden="true" />
            Số liệu chưa khớp? Sửa nhanh 3 ô để tính lại
            <span className="ml-1 text-xs text-primary">
              {showEditForm ? "Thu gọn" : "Mở ô sửa"}
            </span>
          </Button>

          {showEditForm && (
            <form onSubmit={handleRecalcSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-medium text-foreground">
                  <span>Số tiền ghi trên hợp đồng (VND)</span>
                  <NumericFormat
                    value={nominalInput ?? ""}
                    thousandSeparator="."
                    decimalSeparator=","
                    inputMode="numeric"
                    onValueChange={(v) => setNominalInput(v.floatValue)}
                    className={inputClass}
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    {nominalInput ? vndToVietnameseWords(nominalInput) : "Chưa nhập"}
                  </span>
                </label>

                <label className="space-y-1.5 text-sm font-medium text-foreground">
                  <span>Số tiền bạn thực nhận (VND)</span>
                  <NumericFormat
                    value={netInput ?? ""}
                    thousandSeparator="."
                    decimalSeparator=","
                    inputMode="numeric"
                    onValueChange={(v) => setNetInput(v.floatValue)}
                    className={inputClass}
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    {netInput ? vndToVietnameseWords(netInput) : "Chưa nhập"}
                  </span>
                </label>

                <label className="space-y-1.5 text-sm font-medium text-foreground">
                  <span>Tổng số tiền phải trả lại (VND)</span>
                  <NumericFormat
                    value={repayInput ?? ""}
                    thousandSeparator="."
                    decimalSeparator=","
                    inputMode="numeric"
                    onValueChange={(v) => setRepayInput(v.floatValue)}
                    className={inputClass}
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    {repayInput ? vndToVietnameseWords(repayInput) : "Chưa nhập — số này ghi trong hợp đồng"}
                  </span>
                </label>

                <label className="space-y-1.5 text-sm font-medium text-foreground">
                  <span>Thời hạn vay (số ngày)</span>
                  <NumericFormat
                    value={daysInput ?? ""}
                    decimalScale={0}
                    inputMode="numeric"
                    onValueChange={(v) => setDaysInput(v.floatValue)}
                    className={inputClass}
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    {daysInput ? `Tương đương ${formatDaysToVietnamese(daysInput)}` : "Chưa nhập"}
                  </span>
                </label>
              </div>

              <Button type="submit" size="lg" disabled={isRecalculating || !canRecalculate} className="w-full sm:w-auto">
                {isRecalculating ? "Đang tính lại..." : "Tính lại lãi thực tế"}
              </Button>
            </form>
          )}
        </div>

        {verdict.cited_clauses && verdict.cited_clauses.length > 0 && (
          <>
            <Separator />
            <div className="space-y-2">
              <p className="type-heading">
                Căn cứ pháp luật ({verdict.cited_clauses.length} điều khoản đối chiếu)
              </p>
              <ul className="space-y-2">
                {verdict.cited_clauses.map((clause) => (
                  <li key={clause.code} className="flex items-start gap-2 text-sm">
                    <ToneIcon
                      size={16}
                      aria-hidden="true"
                      className={cn("mt-0.5 shrink-0", theme.accentText)}
                    />
                    <span>
                      <span className="font-mono text-xs text-muted-foreground">{clause.code}</span>
                      <span className="block text-foreground">{clause.title}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        <Separator />

        <div className="flex flex-col gap-2 sm:flex-row">
          {copy.primaryActionKind === "stop_and_triage" ? (
            <>
              <Link href="/triage" className={cn(buttonVariants({ size: "lg" }), "sm:flex-1")}>
                <FirstAidKit size={20} aria-hidden="true" />
                Đã lỡ chuyển tiền? Cấp cứu 60 phút
              </Link>
              <Link href="/shield" className={buttonVariants({ variant: "outline", size: "lg" })}>
                <ShieldCheck size={20} aria-hidden="true" />
                Bật Khiên 24h
              </Link>
            </>
          ) : (
            <>
              <Link href="/shield" className={cn(buttonVariants({ size: "lg" }), "sm:flex-1")}>
                <ShieldCheck size={20} aria-hidden="true" />
                Bật Khiên 24h & mời người thân
              </Link>
              <Link href="/triage" className={buttonVariants({ variant: "outline", size: "lg" })}>
                <FirstAidKit size={20} aria-hidden="true" />
                Cấp cứu 60 phút
              </Link>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

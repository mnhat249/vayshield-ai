"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { NumericFormat } from "react-number-format";
import {
  ArrowCounterClockwise,
  Calculator,
  CheckCircle,
  FirstAidKit,
  Gavel,
  PencilSimpleLine,
  PhoneCall,
  QrCode,
  ShieldCheck,
  SpeakerHigh,
  StopCircle,
  WarningOctagon,
  Warning,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { AprComparisonBars, CashflowGapCard } from "@/components/craft/comparison-bars";
import { NumberTicker } from "@/components/craft/number-ticker";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { CompletedAuditResult } from "@/hooks/useSseContractAudit";
import { DAILY_WAGE_PRESETS, VERDICT_COPY, type TrafficTone } from "@/lib/microcopy";
import type { QuickCalculateRequest, RecalculateRequest } from "@/lib/sse-types";
import { formatDaysToVietnamese, vndToVietnameseWords } from "@/lib/vnd-words";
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
        border: "border-[#F2C3BB]",
        bannerBg: "bg-[#FDF2F0]",
        badgeBg: "bg-[#C83E2B] text-white",
        accentText: "text-[#C83E2B]",
        Icon: WarningOctagon,
      };
    case "orange":
    case "amber":
      return {
        border: "border-[#F3CFA3]",
        bannerBg: "bg-[#FEF6EB]",
        badgeBg: "bg-[#B45309] text-white",
        accentText: "text-[#B45309]",
        Icon: Warning,
      };
    case "green":
      return {
        border: "border-[#B2E0CE]",
        bannerBg: "bg-[#ECF8F3]",
        badgeBg: "bg-[#157F5C] text-white",
        accentText: "text-[#157F5C]",
        Icon: CheckCircle,
      };
  }
}

/**
 * Thẻ Biên Lai Phán Quyết Tài Chính (cảm hứng Maybe Finance + Wise + NumberFlow):
 * - Con số lăn cơ học (APR %, ngày công mất) + thanh chọn mức ngày công ngay tại chỗ.
 * - Biểu đồ so sánh với Trần Luật 20% / Ngưỡng Hình Sự 100%.
 * - Không bao giờ có ngõ cụt: luôn mở sẵn bước bảo vệ kế tiếp (Khiên 24h hoặc Cấp cứu 60 Phút).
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

  const aprPercent =
    verdict.apr_vn_365 !== null && verdict.apr_vn_365 !== undefined
      ? Number((verdict.apr_vn_365 * 100).toFixed(1))
      : null;

  // Quy đổi lại số ngày công tức thì khi người dùng bấm chọn mức ngày công tại chỗ!
  const baseWorkdays = verdict.lost_workdays ?? 0;
  const liveWorkdays =
    baseWorkdays > 0 ? Number(((baseWorkdays * 350_000) / Math.max(50_000, dailyWageVnd)).toFixed(1)) : 0;

  // State sửa 3 ô nhanh
  const [showEditForm, setShowEditForm] = useState(copy.shouldAutoExpandEditStrip);
  const [nominalInput, setNominalInput] = useState<number>(fields?.nominal_principal_vnd ?? 10_000_000);
  const [netInput, setNetInput] = useState<number>(fields?.net_disbursed_vnd ?? 6_500_000);
  const [repayInput, setRepayInput] = useState<number>(
    Math.round((fields?.nominal_principal_vnd ?? 10_000_000) * 1.15)
  );
  const [daysInput, setDaysInput] = useState<number>(30);

  const handleRecalcSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (netInput <= 0 || repayInput <= 0 || daysInput <= 0) {
      toast.error("Vui lòng nhập số tiền và số ngày vay lớn hơn 0.");
      return;
    }
    try {
      if (auditId && auditId !== "quick-calc" && result.sanitized?.blur_ok !== false) {
        try {
          await onRecalculate(auditId, {
            net_disbursed_vnd: netInput,
            total_repayment_vnd: repayInput,
            tenure_days: daysInput,
            nominal_principal_vnd: Math.max(nominalInput, netInput),
            deducted_fees_vnd: Math.max(0, nominalInput - netInput),
            upfront_fee_amount_vnd: fields?.upfront_fee_amount_vnd ?? 0,
          });
          toast.success("Đã tính lại lãi thực tế tức thì!");
          return;
        } catch {
          // Rơi êm sang quick-calculate 0-LLM (dành cho mẫu thử 1 chạm không gắn device_id)
        }
      }
      await onQuickCalculate({
        nominal_principal_vnd: Math.max(nominalInput, netInput),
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
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn("surface-paper overflow-hidden rounded-3xl border-2", theme.border)}
    >
      {/* Phần đầu biên lai: Màu đèn giao thông ấm + tiêu đề tiếng Việt đời thường */}
      <div className={cn("border-b border-border/80 p-5 sm:p-6", theme.bannerBg)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide",
              theme.badgeBg
            )}
          >
            <ToneIcon size={16} weight="fill" />
            {copy.badgeLabel}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (isSpeaking) {
                  onStopSpeak();
                } else {
                  void onSpeak(verdict.tts_voice_script || copy.plainAdvice, { force: true });
                }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-xs font-bold text-foreground shadow-2xs transition-colors hover:bg-secondary"
            >
              {isSpeaking ? (
                <>
                  <StopCircle size={16} weight="fill" className="text-[#C83E2B]" />
                  Dừng đọc
                </>
              ) : (
                <>
                  <SpeakerHigh size={16} weight="duotone" className="text-[#0B4F4A]" />
                  Nghe đọc to
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowCounterClockwise size={15} weight="bold" />
              Kiểm tra mới
            </button>
          </div>
        </div>

        <h2 className="mt-4 text-2xl sm:text-[26px] font-extrabold tracking-tight text-foreground leading-snug">
          {copy.plainTitle}
        </h2>
        <p className="mt-2 text-sm sm:text-base leading-relaxed text-foreground/85">
          {copy.plainAdvice}
        </p>

        {fields?.claimed_lender && (
          <p className="mt-3 text-xs font-semibold text-muted-foreground">
            Đơn vị ghi trên giấy tờ:{" "}
            <span className="font-bold text-foreground">{fields.claimed_lender}</span>
            {result.computedInMs ? ` · Tính lại trong ${result.computedInMs}ms` : ""}
          </p>
        )}
      </div>

      {/* Thân biên lai: 2 chỉ số lõi lăn số cơ học (NumberFlow) */}
      <div className="space-y-5 p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {/* Ô 1: Lãi suất thực tế */}
          <div className="rounded-2xl border border-border bg-[#FAF8F4] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Lãi suất thực tế (gồm mọi phí ẩn)
            </p>
            <div className={cn("mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight", theme.accentText)}>
              {isInfiniteApr ? (
                <span className="tabular-nums-mono">Vô cực (∞)</span>
              ) : aprPercent !== null ? (
                <NumberTicker value={aprPercent} suffix="%" decimals={1} />
              ) : (
                <span className="text-xl text-[#B45309]">Cần thêm số tiền trả</span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {isInfiniteApr
                ? "Bắt đóng tiền trước khi giải ngân = 100% dấu hiệu lừa đảo."
                : "Quy đổi chuẩn 365 ngày theo dòng tiền thực nhận về tay."}
            </p>
          </div>

          {/* Ô 2: Quy đổi ngày công lao động + nút chọn mức ngày công tại chỗ */}
          <div className="rounded-2xl border border-border bg-[#FAF8F4] p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Tiền lãi & phí tương đương
            </p>
            <div className="mt-2 flex items-baseline gap-1.5 text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              {liveWorkdays > 0 ? (
                <>
                  <NumberTicker value={liveWorkdays} decimals={1} />
                  <span className="text-base font-bold text-muted-foreground">ngày công</span>
                </>
              ) : (
                <span className="text-xl font-bold text-[#0B4F4A]">
                  {isInfiniteApr ? "Mất trắng phí cọc" : "Nhẹ gánh chi phí"}
                </span>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-muted-foreground">Ngày công của bạn:</span>
              {DAILY_WAGE_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setDailyWageVnd(preset.value)}
                  className={cn(
                    "rounded-lg border px-2 py-0.5 text-[11px] font-bold transition-colors",
                    dailyWageVnd === preset.value
                      ? "border-[#0B4F4A] bg-[#0B4F4A] text-white"
                      : "border-border bg-white text-muted-foreground hover:text-foreground"
                  )}
                >
                  {preset.value / 1000}k
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Đối chiếu tiền danh nghĩa vs thực nhận */}
        <CashflowGapCard
          nominalVnd={fields?.nominal_principal_vnd ?? null}
          netDisbursedVnd={fields?.net_disbursed_vnd ?? null}
          upfrontFeeVnd={fields?.upfront_fee_amount_vnd ?? null}
        />

        {/* Cảnh báo VietQR tài khoản cá nhân / Mule Quorum */}
        {vietqr?.found && (
          <div className="flex items-start gap-3 rounded-2xl border-2 border-[#F2C3BB] bg-[#FDF2F0] p-4">
            <QrCode size={26} weight="duotone" className="mt-0.5 shrink-0 text-[#C83E2B]" />
            <div className="text-sm">
              <p className="font-extrabold text-[#C83E2B]">
                Phát hiện mã QR chuyển khoản tới tài khoản {vietqr.masked_account ?? "cá nhân"}
                {vietqr.mule_quorum_hit ? " — Đã bị nhiều người cảnh báo lừa đảo!" : ""}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground/85">
                Tuyệt đối không quét mã QR chuyển khoản vào số tài khoản cá nhân để &ldquo;xác minh&rdquo;
                hay &ldquo;mở khóa khoản vay&rdquo;.
              </p>
            </div>
          </div>
        )}

        {/* Tổng đài chính thức để kiểm chứng nếu nghi mạo danh */}
        {verdict.official_hotline_verify && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B2E0CE] bg-[#ECF8F3] p-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#157F5C]">
                Tổng đài chính thức đã đối chiếu NHNN
              </p>
              <p className="mt-0.5 tabular-nums-mono text-lg font-extrabold text-foreground">
                {verdict.official_hotline_verify}
              </p>
            </div>
            <a
              href={`tel:${verdict.official_hotline_verify.replace(/\s+/g, "")}`}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0B4F4A] px-4 text-sm font-bold text-white hover:bg-[#083D39]"
            >
              <PhoneCall size={18} weight="fill" />
              Gọi kiểm chứng ngay
            </a>
          </div>
        )}

        {/* Biểu đồ so sánh ngưỡng luật Việt Nam (Tremor-style) */}
        <AprComparisonBars realAprPercent={aprPercent} isAdvanceFeeScam={isInfiniteApr} />

        {/* Sửa 3 con số nếu ảnh mờ hoặc muốn tự thử lại */}
        <div className="rounded-2xl border border-border bg-card">
          <button
            type="button"
            onClick={() => setShowEditForm((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left text-sm font-bold text-foreground hover:bg-[#FAF8F4] rounded-2xl transition-colors"
          >
            <span className="flex items-center gap-2">
              <PencilSimpleLine size={18} weight="duotone" className="text-[#0B4F4A]" />
              Số liệu chưa khớp? Tự sửa nhanh 3 ô để tính lại trong 1 giây
            </span>
            <span className="text-xs font-semibold text-[#0B4F4A]">
              {showEditForm ? "Thu gọn" : "Mở ô sửa"}
            </span>
          </button>

          {showEditForm && (
            <form onSubmit={handleRecalcSubmit} className="space-y-4 border-t border-border p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5 text-xs font-bold text-foreground">
                  <span>Số tiền ghi trên hợp đồng (VND)</span>
                  <NumericFormat
                    value={nominalInput}
                    thousandSeparator="."
                    decimalSeparator=","
                    onValueChange={(v) => setNominalInput(v.floatValue ?? 0)}
                    className="h-11 w-full rounded-xl border border-input bg-[#FAF8F4] px-3 tabular-nums-mono text-sm font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                  />
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {vndToVietnameseWords(nominalInput)}
                  </span>
                </label>

                <label className="space-y-1.5 text-xs font-bold text-foreground">
                  <span>Số tiền bạn THỰC NHẬN (VND)</span>
                  <NumericFormat
                    value={netInput}
                    thousandSeparator="."
                    decimalSeparator=","
                    onValueChange={(v) => setNetInput(v.floatValue ?? 0)}
                    className="h-11 w-full rounded-xl border border-input bg-[#FAF8F4] px-3 tabular-nums-mono text-sm font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                  />
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {vndToVietnameseWords(netInput)}
                  </span>
                </label>

                <label className="space-y-1.5 text-xs font-bold text-foreground">
                  <span>Tổng số tiền phải trả lại (VND)</span>
                  <NumericFormat
                    value={repayInput}
                    thousandSeparator="."
                    decimalSeparator=","
                    onValueChange={(v) => setRepayInput(v.floatValue ?? 0)}
                    className="h-11 w-full rounded-xl border border-input bg-[#FAF8F4] px-3 tabular-nums-mono text-sm font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                  />
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    {vndToVietnameseWords(repayInput)}
                  </span>
                </label>

                <label className="space-y-1.5 text-xs font-bold text-foreground">
                  <span>Thời hạn vay (số ngày)</span>
                  <NumericFormat
                    value={daysInput}
                    decimalScale={0}
                    onValueChange={(v) => setDaysInput(v.floatValue ?? 1)}
                    className="h-11 w-full rounded-xl border border-input bg-[#FAF8F4] px-3 tabular-nums-mono text-sm font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                  />
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    Tương đương {formatDaysToVietnamese(daysInput)}
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isRecalculating}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B4F4A] px-5 text-sm font-bold text-white transition-colors hover:bg-[#083D39] disabled:opacity-60"
              >
                <Calculator size={18} weight="duotone" />
                {isRecalculating ? "Đang tính lại..." : "Tính lại lãi thực tế ngay"}
              </button>
            </form>
          )}
        </div>

        {/* Căn cứ pháp lý trích dẫn xác thực */}
        {verdict.cited_clauses && verdict.cited_clauses.length > 0 && (
          <Accordion className="rounded-2xl border border-border bg-[#FAF8F4] px-4">
            <AccordionItem value="legal-basis" className="border-none">
              <AccordionTrigger className="py-3.5 text-sm font-bold text-foreground hover:no-underline">
                <span className="flex items-center gap-2">
                  <Gavel size={18} weight="duotone" className="text-[#0B4F4A]" />
                  Căn cứ pháp luật Việt Nam ({verdict.cited_clauses.length} điều khoản đối chiếu)
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-4 space-y-2">
                {verdict.cited_clauses.map((clause) => (
                  <div
                    key={clause.code}
                    className="rounded-xl border border-border bg-white px-3.5 py-2.5 text-xs"
                  >
                    <span className="tabular-nums-mono font-bold text-[#0B4F4A]">{clause.code}</span>
                    <p className="mt-0.5 font-medium text-foreground">{clause.title}</p>
                  </div>
                ))}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        )}

        {/* Hành động tiếp theo (Zero-Dead-End) */}
        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
          {copy.primaryActionKind === "stop_and_triage" ? (
            <>
              <Link
                href="/triage"
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#C83E2B] px-5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#A93121]"
              >
                <FirstAidKit size={20} weight="fill" />
                Đã lỡ chuyển tiền? Cấp cứu 60 Phút Vàng
              </Link>
              <Link
                href="/shield"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-white px-5 text-sm font-bold text-foreground transition-colors hover:bg-secondary"
              >
                <ShieldCheck size={20} weight="duotone" className="text-[#0B4F4A]" />
                Bật Khiên 24h phòng bị gọi lừa
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/shield"
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B4F4A] px-5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#083D39]"
              >
                <ShieldCheck size={20} weight="fill" />
                Bật Khiên Bảo Vệ 24h & Mời Người Thân
              </Link>
              <Link
                href="/triage"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground"
              >
                <FirstAidKit size={18} weight="duotone" />
                Cấp cứu 60 phút
              </Link>
            </>
          )}
        </div>
      </div>
    </motion.article>
  );
}

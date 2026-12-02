"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { NumericFormat } from "react-number-format";
import {
  ArrowRight,
  Calculator,
  Camera,
  CheckCircle,
  FirstAidKit,
  Microphone,
  ShieldCheck,
  Sparkle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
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

/**
 * Màn hình chính người mới dùng app (/):
 * - 0 giây mở lên hiểu ngay, KHÔNG bị Modal chặn.
 * - 3 lối chọn nhu cầu đời thường + Khung tải ảnh Pro + Nhập nhanh 3 số + 3 mẫu thực tế 1 chạm.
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

  const isDone = state.status === "done" && Boolean(state.result);
  if (onAuditCompleted) {
    // Không gọi setState trực tiếp trong render; trang cha truyền callback ổn định khi cần
  }

  const handleRunPhotoAudit = async () => {
    if (files.length === 0) {
      toast.info("Bạn hãy chọn ít nhất 1 ảnh hợp đồng, hoặc bấm thử 1 trong 3 mẫu bên dưới nhé.");
      return;
    }
    await runAudit(files, { captureSource: "GALLERY" });
    onAuditCompleted?.(true);
  };

  const handleRunSample = async (sampleId: string) => {
    await runSample(sampleId, dailyWageVnd);
    onAuditCompleted?.(true);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualNet <= 0 || manualRepay <= 0 || manualDays <= 0) {
      toast.error("Vui lòng nhập đủ 3 con số lớn hơn 0.");
      return;
    }
    await runQuickCalculate({
      nominal_principal_vnd: Math.max(manualNominal, manualNet),
      net_disbursed_vnd: manualNet,
      total_repayment_vnd: manualRepay,
      tenure_days: manualDays,
      daily_wage_vnd: dailyWageVnd,
      upfront_fee_demanded: manualUpfront,
      upfront_fee_amount_vnd: manualUpfront ? 1_000_000 : null,
    });
    onAuditCompleted?.(true);
  };

  const handleResetAll = () => {
    reset();
    setFiles([]);
    onAuditCompleted?.(false);
  };

  return (
    <div className="space-y-6">
      {/* Đang chạy SSE 5 pha */}
      {(state.status === "sanitizing" || state.status === "streaming") && (
        <SseTimeline completedStepCount={state.completedStepCount} status={state.status} />
      )}

      {/* Đã có Phán Quyết Tài Chính */}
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

      {/* Trạng thái lỗi có lối thoát 1 chạm (không bao giờ chết luồng) */}
      {state.status === "error" && (
        <div className="surface-paper rounded-2xl border-2 border-[#F3CFA3] bg-[#FEF6EB] p-5 space-y-3">
          <div className="flex items-start gap-3">
            <WarningOctagon size={24} weight="duotone" className="mt-0.5 shrink-0 text-[#B45309]" />
            <div>
              <h3 className="text-base font-extrabold text-foreground">
                Ảnh hơi khó đọc hoặc kết nối đang bận
              </h3>
              <p className="mt-1 text-sm text-foreground/85">
                {state.errorMessage ||
                  "Bạn không cần chờ: hãy nhập nhanh 3 con số vay, thực nhận và phải trả — VayShield tính ngay trong 1 giây."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                reset();
                setInputMode("manual");
              }}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#0B4F4A] px-4 text-sm font-bold text-white hover:bg-[#083D39]"
            >
              <Calculator size={18} weight="duotone" />
              Chuyển sang nhập nhanh 3 con số
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-bold text-foreground hover:bg-secondary"
            >
              Chọn ảnh khác
            </button>
          </div>
        </div>
      )}

      {/* Trạng thái mở đầu (0 giây, KHÔNG bị Modal chặn!) */}
      {state.status === "idle" && (
        <>
          {/* Hero Editorial Ấm Áp */}
          <section className="space-y-3">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-border bg-white px-3.5 py-1.5 text-xs font-semibold text-muted-foreground shadow-2xs">
              <span className="inline-flex items-center gap-1 font-bold text-[#0B4F4A]">
                <CheckCircle size={15} weight="fill" />
                Miễn phí & Ẩn danh
              </span>
              <span aria-hidden="true">·</span>
              <span>Không lưu ảnh gốc</span>
              <span aria-hidden="true">·</span>
              <span>Không giữ tiền / OTP</span>
            </div>

            <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-foreground leading-[1.2]">
              Đừng vội ký hay chuyển tiền —{" "}
              <span className="text-[#0B4F4A]">kiểm tra hợp đồng vay</span> trong 10 giây
            </h1>
            <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-muted-foreground">
              Chọn việc bạn cần hỗ trợ ngay bên dưới. VayShield tự tính lãi thực tế theo luật Việt
              Nam, phát hiện bẫy thu phí mở khóa và bảo vệ bạn cùng gia đình trong 24 giờ sau khi
              nhận tiền.
            </p>
          </section>

          {/* 3 Lối Chọn Nhu Cầu Lớn (Origin UI Choice Cards) */}
          <section aria-label="Chọn nhu cầu nhanh" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setInputMode("photo");
                document.getElementById("audit-input-card")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="group surface-paper flex flex-col items-start rounded-2xl p-4 text-left transition-all hover:border-[#0B4F4A]/50 hover:shadow-md"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-[#E7F3F1] text-[#0B4F4A]">
                <Camera size={22} weight="duotone" />
              </span>
              <p className="mt-3 text-sm font-extrabold text-foreground">
                1. Tôi sắp vay tiền
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Chụp ảnh hợp đồng hoặc nhập 3 con số để soi lãi thật & phí ẩn trước khi ký.
              </p>
            </button>

            <Link
              href="/shield"
              className="group surface-paper flex flex-col items-start rounded-2xl p-4 text-left transition-all hover:border-[#0B4F4A]/50 hover:shadow-md"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-[#ECF8F3] text-[#157F5C]">
                <ShieldCheck size={22} weight="duotone" />
              </span>
              <p className="mt-3 flex items-center gap-1 text-sm font-extrabold text-foreground">
                2. Vừa nhận giải ngân
                <ArrowRight size={14} weight="bold" className="text-[#0B4F4A] transition-transform group-hover:translate-x-0.5" />
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Bật Khiên 24h & ghép người thân (không lộ số tiền) để chặn cuộc gọi lừa chuyển lại.
              </p>
            </Link>

            <Link
              href="/triage"
              className="group surface-paper flex flex-col items-start rounded-2xl border-[#F2C3BB] bg-[#FDF2F0]/65 p-4 text-left transition-all hover:border-[#C83E2B] hover:shadow-md"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-[#C83E2B] text-white">
                <FirstAidKit size={22} weight="duotone" />
              </span>
              <p className="mt-3 flex items-center gap-1 text-sm font-extrabold text-[#C83E2B]">
                3. Lỡ chuyển tiền rồi!
                <ArrowRight size={14} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground/80">
                Mở Cấp Cứu 60 Phút Vàng: gọi khóa tài khoản 18 ngân hàng & xuất PDF tố giác ngay.
              </p>
            </Link>
          </section>

          {/* Khung Kiểm Tra Chính: Ảnh/QR · Nhập 3 số · Giọng nói */}
          <section id="audit-input-card" className="surface-paper rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
              <div className="inline-flex rounded-xl border border-border bg-[#F4F0E8] p-1">
                <button
                  type="button"
                  onClick={() => setInputMode("photo")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-bold transition-all",
                    inputMode === "photo"
                      ? "bg-white text-[#0B4F4A] shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Camera size={17} weight="duotone" />
                  Tải / Chụp ảnh
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("manual")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-bold transition-all",
                    inputMode === "manual"
                      ? "bg-white text-[#0B4F4A] shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Calculator size={17} weight="duotone" />
                  Nhập nhanh 3 con số
                </button>
              </div>

              <button
                type="button"
                onClick={() => setVoiceOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-white px-3.5 text-xs sm:text-sm font-bold text-foreground transition-colors hover:border-[#0B4F4A]/40 hover:bg-[#FAF8F4]"
              >
                <Microphone size={18} weight="duotone" className="text-[#0B4F4A]" />
                Nói bằng giọng nói
              </button>
            </div>

            {inputMode === "photo" ? (
              <div className="space-y-4">
                <FileDropzonePro files={files} onFilesChange={setFiles} />

                <button
                  type="button"
                  onClick={() => void handleRunPhotoAudit()}
                  disabled={files.length === 0}
                  className={cn(
                    "inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-base font-extrabold transition-all",
                    files.length > 0
                      ? "bg-[#0B4F4A] text-white shadow-sm hover:bg-[#083D39]"
                      : "cursor-not-allowed bg-[#E7E2D7] text-muted-foreground"
                  )}
                >
                  <ShieldCheck size={22} weight="fill" />
                  {files.length > 0
                    ? `Bắt đầu kiểm tra ${files.length} trang ảnh ngay`
                    : "Chọn ít nhất 1 ảnh ở khung trên (hoặc bấm mẫu thử bên dưới)"}
                </button>
              </div>
            ) : (
              <form onSubmit={handleManualSubmit} className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Không cần chụp ảnh — chỉ cần điền 3 con số nhân viên cho vay nói với bạn để biết
                  lãi suất thật ngay lập tức:
                </p>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <label className="space-y-1.5 text-xs font-bold text-foreground">
                    <span>1. Số tiền ghi trên hợp đồng (VND)</span>
                    <NumericFormat
                      value={manualNominal}
                      thousandSeparator="."
                      decimalSeparator=","
                      onValueChange={(v) => setManualNominal(v.floatValue ?? 0)}
                      className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-base font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                    />
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      {vndToVietnameseWords(manualNominal)}
                    </span>
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-foreground">
                    <span>2. Số tiền bạn THỰC NHẬN về túi (VND)</span>
                    <NumericFormat
                      value={manualNet}
                      thousandSeparator="."
                      decimalSeparator=","
                      onValueChange={(v) => setManualNet(v.floatValue ?? 0)}
                      className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-base font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                    />
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      {vndToVietnameseWords(manualNet)}
                    </span>
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-foreground">
                    <span>3. Tổng tiền phải trả cả gốc lẫn lãi (VND)</span>
                    <NumericFormat
                      value={manualRepay}
                      thousandSeparator="."
                      decimalSeparator=","
                      onValueChange={(v) => setManualRepay(v.floatValue ?? 0)}
                      className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-base font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                    />
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      {vndToVietnameseWords(manualRepay)}
                    </span>
                  </label>

                  <label className="space-y-1.5 text-xs font-bold text-foreground">
                    <span>4. Thời hạn trả (tính bằng ngày)</span>
                    <NumericFormat
                      value={manualDays}
                      decimalScale={0}
                      onValueChange={(v) => setManualDays(v.floatValue ?? 1)}
                      className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-base font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
                    />
                    <span className="block text-[11px] font-medium text-muted-foreground">
                      Tương đương {formatDaysToVietnamese(manualDays)}
                    </span>
                  </label>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-[#FAF8F4] px-3.5 py-3 text-sm font-semibold text-foreground">
                  <input
                    type="checkbox"
                    checked={manualUpfront}
                    onChange={(e) => setManualUpfront(e.target.checked)}
                    className="size-4 accent-[#C83E2B]"
                  />
                  Bên cho vay đòi chuyển tiền phí/cọc trước rồi mới giải ngân
                </label>

                <button
                  type="submit"
                  className="inline-flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#0B4F4A] px-5 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-[#083D39]"
                >
                  <Calculator size={20} weight="duotone" />
                  Tính lãi suất thật & kiểm tra dấu hiệu lừa đảo
                </button>
              </form>
            )}
          </section>

          {/* 3 Thẻ Mẫu Thực Tế 1 Chạm (Thay hoàn toàn công tắc "Dùng thử" gây hiểu lầm!) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkle size={18} weight="duotone" className="text-[#0B4F4A]" />
                <h2 className="text-sm font-extrabold text-foreground">
                  Chưa có ảnh trong máy? Bấm xem thử ngay 3 tình huống thực tế
                </h2>
              </div>
              <span className="hidden sm:inline text-xs font-medium text-muted-foreground">
                Chạy thật qua động cơ toán học
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {bootstrap.quick_samples.map((sample) => {
                const isRed = sample.tone === "red";
                const isGreen = sample.tone === "green";
                return (
                  <motion.button
                    key={sample.sample_id}
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.99 }}
                    onClick={() => void handleRunSample(sample.sample_id)}
                    className="surface-paper group flex flex-col justify-between rounded-2xl p-4 text-left transition-all hover:border-[#0B4F4A]/45"
                  >
                    <div>
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold",
                          isRed
                            ? "bg-[#FDF2F0] text-[#C83E2B]"
                            : isGreen
                              ? "bg-[#ECF8F3] text-[#157F5C]"
                              : "bg-[#FEF6EB] text-[#B45309]"
                        )}
                      >
                        {sample.badge_vi}
                      </span>
                      <p className="mt-2.5 text-sm font-extrabold leading-snug text-foreground">
                        {sample.title_vi}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {sample.subtitle_vi}
                      </p>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between border-t border-border/70 pt-2.5">
                      <span
                        className={cn(
                          "tabular-nums-mono text-[11px] font-extrabold",
                          isRed ? "text-[#C83E2B]" : isGreen ? "text-[#157F5C]" : "text-[#B45309]"
                        )}
                      >
                        {sample.highlight_metric_vi}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B4F4A] group-hover:underline">
                        Thử ngay
                        <ArrowRight size={13} weight="bold" />
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Ngăn kéo đọc miệng / ghi âm điều khoản */}
      <VoiceTermsDrawer
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        auth={auth}
        onResultReady={(res) => {
          setVoiceResult(res.audit_id, res.verdict);
          onAuditCompleted?.(true);
        }}
      />
    </div>
  );
}

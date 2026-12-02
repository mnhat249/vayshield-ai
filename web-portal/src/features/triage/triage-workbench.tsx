"use client";

import { useState } from "react";
import { NumericFormat } from "react-number-format";
import {
  CheckCircle,
  ClockCountdown,
  FilePdf,
  FirstAidKit,
  PhoneCall,
  SpinnerGap,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { BankCommandPicker } from "@/components/craft/bank-command-picker";
import { NumberTicker } from "@/components/craft/number-ticker";
import {
  createGoldenHourDossier,
  downloadGoldenHourPdf,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import {
  SCAM_CHANNEL_LABELS,
  VERIFIED_NAPAS_BANKS,
  type VerifiedBankOption,
} from "@/lib/microcopy";
import type {
  GoldenHourDossierRequest,
  GoldenHourDossierResponse,
  ScamChannel,
} from "@/lib/sse-types";
import { vndToVietnameseWords } from "@/lib/vnd-words";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

const TIME_PRESETS = [
  { minutesAgo: 5, label: "Vừa xong (5 phút)" },
  { minutesAgo: 15, label: "15 phút trước" },
  { minutesAgo: 30, label: "30 phút trước" },
  { minutesAgo: 75, label: "Hơn 1 giờ trước" },
] as const;

const SCAM_CHANNELS: ScamChannel[] = [
  "ZALO_OR_OTT",
  "PHONE_CALL",
  "FAKE_LOAN_APP",
  "SOCIAL_MEDIA",
  "SMS",
  "OTHER",
];

/**
 * Chặng 4: Cấp Cứu 60 Phút Vàng (/triage):
 * - Tìm nhanh 18 ngân hàng NAPAS bằng cmdk (gõ "vcb", "mb", "tcb"...) + nút gọi 1 chạm.
 * - Kịch bản 3 câu đọc sẵn cho tổng đài viên + tạo & tải Hồ Sơ Tố Giác PDF ngay lập tức.
 */
export function TriageWorkbench() {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const auth: BorrowerAuthOptions = { dailyWageVnd, consents };

  const [selectedBank, setSelectedBank] = useState<VerifiedBankOption>(VERIFIED_NAPAS_BANKS[0]);
  const [minutesAgo, setMinutesAgo] = useState<number>(15);
  const [channel, setChannel] = useState<ScamChannel>("ZALO_OR_OTT");
  const [amountLostVnd, setAmountLostVnd] = useState<number>(3_500_000);
  const [scammerAccount, setScammerAccount] = useState("");
  const [summaryNote, setSummaryNote] = useState("");

  const [isCreating, setIsCreating] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [dossier, setDossier] = useState<GoldenHourDossierResponse | null>(null);

  const goldenMinutesLeft = Math.max(0, 60 - minutesAgo);

  const amountToBucket = (
    vnd: number
  ): GoldenHourDossierRequest["amount_bucket_tier"] => {
    if (vnd < 3_000_000) return "TIER_UNDER_3M";
    if (vnd < 10_000_000) return "TIER_3M_10M";
    if (vnd < 30_000_000) return "TIER_10M_30M";
    if (vnd < 100_000_000) return "TIER_30M_100M";
    return "TIER_OVER_100M";
  };

  const maskAccount = (raw: string): string | null => {
    const cleaned = raw.replace(/\s+/g, "");
    if (!cleaned) return null;
    if (cleaned.length <= 4) return `****${cleaned}`;
    return `****${cleaned.slice(-4)}`;
  };

  const buildPayload = (): GoldenHourDossierRequest => ({
    transferred_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    victim_bank_bin: selectedBank.bin,
    mule_masked_account: maskAccount(scammerAccount),
    amount_bucket_tier: amountToBucket(amountLostVnd),
    scam_channel: channel,
  });

  const handleGenerateDossier = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    try {
      const res = await createGoldenHourDossier(buildPayload(), auth);
      setDossier(res);
      toast.success("Đã tạo xong kịch bản gọi tổng đài & hồ sơ tố giác!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa lập được hồ sơ, vui lòng thử lại.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      const blob = await downloadGoldenHourPdf(buildPayload(), auth);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `VayShield-HoSo-CapCuu-${selectedBank.shortName}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Đã tải về Hồ Sơ Tố Giác PDF!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa xuất được file PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner 60 Phút Vàng khẩn cấp nhưng bình tĩnh */}
      <section className="rounded-3xl border-2 border-[#F2C3BB] bg-[#FDF2F0] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C83E2B] px-3 py-1 text-xs font-extrabold text-white">
              <FirstAidKit size={15} weight="fill" />
              Cấp Cứu 60 Phút Vàng · Bình tĩnh làm từng bước
            </span>
            <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-foreground leading-snug">
              Gọi khóa tài khoản ngân hàng NGAY, sau đó tải hồ sơ tố giác
            </h1>
            <p className="text-sm text-foreground/80">
              Trong 60 phút đầu tiên, khả năng ngân hàng phong tỏa tạm thời luồng tiền chuyển nhầm
              hoặc lừa đảo là cao nhất.
            </p>
          </div>

          <div className="rounded-2xl border border-[#F2C3BB] bg-white px-4 py-3 text-center">
            <p className="flex items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#C83E2B]">
              <ClockCountdown size={15} weight="duotone" />
              Thời gian vàng còn lại
            </p>
            <div className="mt-1 text-3xl font-extrabold text-[#C83E2B]">
              <NumberTicker value={goldenMinutesLeft} suffix=" phút" />
            </div>
          </div>
        </div>
      </section>

      {/* Bước 1: Tìm nhanh 18 ngân hàng NAPAS bằng CMDK & Gọi ngay */}
      <section className="surface-paper rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
            Bước 1 · Ưu tiên số 1
          </p>
          <h2 className="mt-0.5 text-lg font-extrabold text-foreground">
            Chọn ngân hàng bạn vừa dùng để chuyển tiền
          </h2>
        </div>

        <BankCommandPicker selectedBin={selectedBank.bin} onSelect={setSelectedBank} />

        {/* Kịch bản 3 câu đọc sẵn cho người đang run */}
        <div className="rounded-2xl border border-border bg-[#FAF8F4] p-4 space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B4F4A]">
            <PhoneCall size={15} weight="duotone" />
            Đọc đúng 3 câu này khi tổng đài viên bắt máy
          </p>
          <ol className="list-decimal space-y-1.5 pl-4 text-sm leading-relaxed text-foreground">
            <li>
              &ldquo;Tôi vừa bị lừa đảo chuyển khoản qua mạng cách đây{" "}
              <strong>{minutesAgo} phút</strong>, đề nghị ngân hàng ghi nhận khẩn cấp và hỗ trợ tra
              soát phong tỏa.&rdquo;
            </li>
            <li>
              &ldquo;Tôi đề nghị <strong>khóa tạm thời thẻ / dịch vụ chuyển tiền online</strong> nếu
              tôi đã lỡ bấm link lạ hoặc đọc mã OTP.&rdquo;
            </li>
            <li>
              &ldquo;Xin cấp cho tôi <strong>mã số tiếp nhận / sao kê giao dịch</strong> để nộp cho
              Công an phường gần nhất.&rdquo;
            </li>
          </ol>
        </div>
      </section>

      {/* Bước 2: Lập & Tải Hồ Sơ Tố Giác PDF */}
      <section className="surface-paper rounded-3xl p-5 sm:p-6 space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
            Bước 2 · Lưu bằng chứng &amp; Trình báo Công an
          </p>
          <h2 className="mt-0.5 text-lg font-extrabold text-foreground">
            Tạo nhanh Hồ Sơ Cấp Cứu PDF chuẩn trình báo
          </h2>
        </div>

        <form onSubmit={handleGenerateDossier} className="space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-bold text-foreground">Bạn chuyển tiền cách đây bao lâu?</span>
            <div className="flex flex-wrap gap-2">
              {TIME_PRESETS.map((p) => (
                <button
                  key={p.minutesAgo}
                  type="button"
                  onClick={() => setMinutesAgo(p.minutesAgo)}
                  className={cn(
                    "rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors",
                    minutesAgo === p.minutesAgo
                      ? "border-[#0B4F4A] bg-[#0B4F4A] text-white"
                      : "border-border bg-[#FAF8F4] text-foreground hover:bg-secondary"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="space-y-1.5 text-xs font-bold text-foreground">
              <span>Số tiền đã chuyển (VND)</span>
              <NumericFormat
                value={amountLostVnd}
                thousandSeparator="."
                decimalSeparator=","
                onValueChange={(v) => setAmountLostVnd(v.floatValue ?? 0)}
                className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-base font-bold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
              />
              <span className="block text-[11px] font-medium text-muted-foreground">
                {vndToVietnameseWords(amountLostVnd)}
              </span>
            </label>

            <label className="space-y-1.5 text-xs font-bold text-foreground">
              <span>Kẻ lừa đảo liên hệ qua kênh nào?</span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as ScamChannel)}
                className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 text-sm font-semibold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
              >
                {SCAM_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {SCAM_CHANNEL_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-bold text-foreground sm:col-span-2">
              <span>Số tài khoản kẻ lừa đảo (nếu có — để in vào đơn trình báo)</span>
              <input
                type="text"
                value={scammerAccount}
                onChange={(e) => setScammerAccount(e.target.value)}
                placeholder="VD: 1903xxxxxxx (không bắt buộc)"
                className="h-12 w-full rounded-xl border border-input bg-[#FAF8F4] px-3.5 tabular-nums-mono text-sm font-semibold focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
              />
            </label>

            <label className="space-y-1.5 text-xs font-bold text-foreground sm:col-span-2">
              <span>Tóm tắt ngắn điều đã xảy ra (không bắt buộc)</span>
              <textarea
                rows={2}
                value={summaryNote}
                onChange={(e) => setSummaryNote(e.target.value)}
                placeholder="VD: Đối tượng mạo danh nhân viên vay vốn yêu cầu chuyển phí mở băng..."
                className="w-full rounded-xl border border-input bg-[#FAF8F4] p-3 text-sm font-medium focus:border-[#0B4F4A] focus:bg-white focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B4F4A] px-5 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-[#083D39] disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <SpinnerGap size={18} weight="bold" className="animate-spin" />
                  Đang lập hồ sơ...
                </>
              ) : (
                <>
                  <CheckCircle size={18} weight="fill" />
                  Tạo danh sách việc cần làm &amp; Hồ sơ
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-[#0B4F4A] bg-white px-5 text-sm font-extrabold text-[#0B4F4A] transition-colors hover:bg-[#E7F3F1] disabled:opacity-60"
            >
              {isDownloadingPdf ? (
                <>
                  <SpinnerGap size={18} weight="bold" className="animate-spin" />
                  Đang tạo PDF...
                </>
              ) : (
                <>
                  <FilePdf size={20} weight="duotone" />
                  Tải ngay Hồ Sơ PDF
                </>
              )}
            </button>
          </div>
        </form>

        {dossier && (
          <div className="rounded-2xl border border-[#B2E0CE] bg-[#ECF8F3] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-[#157F5C]">
                Hồ sơ đã sẵn sàng · Còn {dossier.golden_hour_remaining_minutes} phút vàng · Công an{" "}
                {dossier.police_hotline}
              </p>
              <span className="tabular-nums-mono text-xs font-bold text-[#157F5C]">
                #{dossier.dossier_id.slice(0, 8)}
              </span>
            </div>
            <ul className="space-y-1.5 text-xs font-medium text-foreground">
              {dossier.steps_vi.map((item: string, idx: number) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle size={15} weight="fill" className="mt-0.5 shrink-0 text-[#157F5C]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            {dossier.police_report_draft_vi && (
              <pre className="whitespace-pre-wrap rounded-xl border border-border bg-white p-3 font-sans text-xs leading-relaxed text-foreground">
                {dossier.police_report_draft_vi}
              </pre>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

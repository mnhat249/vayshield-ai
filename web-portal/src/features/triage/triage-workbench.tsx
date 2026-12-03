"use client";

import { useState } from "react";
import { NumericFormat } from "react-number-format";
import { CheckCircle, FilePdf, SpinnerGap } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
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
 * Chặng 4: cấp cứu 60 phút (/triage):
 * - Tìm ngân hàng NAPAS bằng cmdk + nút gọi 1 chạm.
 * - Kịch bản 3 câu đọc sẵn cho tổng đài viên + tạo và tải hồ sơ tố giác PDF.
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
      toast.success("Đã tải về hồ sơ tố giác PDF!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chưa xuất được file PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const urgencyIndicator =
    goldenMinutesLeft <= 15
      ? "[&_[data-slot=progress-indicator]]:bg-danger"
      : goldenMinutesLeft <= 40
        ? "[&_[data-slot=progress-indicator]]:bg-caution"
        : "[&_[data-slot=progress-indicator]]:bg-safe";
  const urgencyText =
    goldenMinutesLeft <= 15
      ? "text-danger"
      : goldenMinutesLeft <= 40
        ? "text-caution"
        : "text-safe";

  const stepNumber =
    "flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-medium tabular-nums";
  const fieldLabel = "block space-y-1.5 text-sm font-medium text-foreground";
  const fieldControl =
    "h-11 w-full rounded-md border border-input bg-card px-3 text-base tabular-nums transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-10 sm:text-sm";

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="type-display">Cấp cứu 60 phút</h1>
        <p className="max-w-prose text-base text-muted-foreground">
          Gọi khóa tài khoản ngân hàng ngay, sau đó tải hồ sơ tố giác. Trong 60 phút đầu, khả năng
          ngân hàng phong tỏa tạm thời luồng tiền là cao nhất.
        </p>
        <Progress
          value={(goldenMinutesLeft / 60) * 100}
          className={cn("max-w-md gap-2", urgencyIndicator)}
        >
          <div className="flex w-full items-baseline justify-between gap-3">
            <span className="text-sm text-muted-foreground">Thời gian vàng còn lại</span>
            <span className={cn("type-figure", urgencyText)}>
              <NumberTicker value={goldenMinutesLeft} suffix=" phút" />
            </span>
          </div>
        </Progress>
      </header>

      <ol className="space-y-8">
        <li className="flex gap-4">
          <span className={stepNumber}>1</span>
          <div className="min-w-0 flex-1 space-y-4">
            <div className="space-y-1">
              <h2 className="type-heading">Chọn ngân hàng bạn vừa dùng để chuyển tiền</h2>
              <p className="text-sm text-muted-foreground">
                Gọi đúng số tổng đài đã đối chiếu và yêu cầu khóa tạm thời.
              </p>
            </div>

            <BankCommandPicker selectedBin={selectedBank.bin} onSelect={setSelectedBank} />

            <div className="space-y-2">
              <h3 className="text-sm font-medium">Đọc đúng 3 câu này khi tổng đài viên bắt máy</h3>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-foreground">
                <li>
                  &ldquo;Tôi vừa bị lừa đảo chuyển khoản qua mạng cách đây{" "}
                  <strong className="font-semibold">{minutesAgo} phút</strong>, đề nghị ngân hàng
                  ghi nhận khẩn cấp và hỗ trợ tra soát phong tỏa.&rdquo;
                </li>
                <li>
                  &ldquo;Tôi đề nghị{" "}
                  <strong className="font-semibold">
                    khóa tạm thời thẻ / dịch vụ chuyển tiền online
                  </strong>{" "}
                  nếu tôi đã lỡ bấm link lạ hoặc đọc mã OTP.&rdquo;
                </li>
                <li>
                  &ldquo;Xin cấp cho tôi{" "}
                  <strong className="font-semibold">mã số tiếp nhận / sao kê giao dịch</strong> để
                  nộp cho Công an phường gần nhất.&rdquo;
                </li>
              </ol>
            </div>
          </div>
        </li>

        <li className="flex gap-4">
          <span className={stepNumber}>2</span>
          <div className="min-w-0 flex-1 space-y-4">
            <div className="space-y-1">
              <h2 className="type-heading">Tạo hồ sơ cấp cứu PDF để trình báo Công an</h2>
              <p className="text-sm text-muted-foreground">
                Lưu bằng chứng ngay khi còn nhớ rõ giờ chuyển và kênh liên hệ.
              </p>
            </div>

            <form onSubmit={handleGenerateDossier} className="space-y-4">
              <div className="space-y-2">
                <span className="text-sm font-medium text-foreground">
                  Bạn chuyển tiền cách đây bao lâu?
                </span>
                <div className="flex flex-wrap gap-2">
                  {TIME_PRESETS.map((p) => (
                    <Button
                      key={p.minutesAgo}
                      type="button"
                      variant={minutesAgo === p.minutesAgo ? "default" : "outline"}
                      onClick={() => setMinutesAgo(p.minutesAgo)}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className={fieldLabel}>
                  <span>Số tiền đã chuyển (VND)</span>
                  <NumericFormat
                    value={amountLostVnd}
                    thousandSeparator="."
                    decimalSeparator=","
                    onValueChange={(v) => setAmountLostVnd(v.floatValue ?? 0)}
                    className={fieldControl}
                  />
                  <span className="block text-xs font-normal text-muted-foreground">
                    {vndToVietnameseWords(amountLostVnd)}
                  </span>
                </label>

                <label className={fieldLabel}>
                  <span>Kẻ lừa đảo liên hệ qua kênh nào?</span>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as ScamChannel)}
                    className={fieldControl}
                  >
                    {SCAM_CHANNELS.map((c) => (
                      <option key={c} value={c}>
                        {SCAM_CHANNEL_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={cn(fieldLabel, "sm:col-span-2")}>
                  <span>Số tài khoản kẻ lừa đảo (nếu có, để in vào đơn trình báo)</span>
                  <Input
                    type="text"
                    value={scammerAccount}
                    onChange={(e) => setScammerAccount(e.target.value)}
                    placeholder="VD: 1903xxxxxxx (không bắt buộc)"
                    className="tabular-nums"
                  />
                </label>

                <label className={cn(fieldLabel, "sm:col-span-2")}>
                  <span>Tóm tắt ngắn điều đã xảy ra (không bắt buộc)</span>
                  <textarea
                    rows={2}
                    value={summaryNote}
                    onChange={(e) => setSummaryNote(e.target.value)}
                    placeholder="VD: Đối tượng mạo danh nhân viên vay vốn yêu cầu chuyển phí mở băng..."
                    className="w-full rounded-md border border-input bg-card p-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="submit"
                  size="lg"
                  disabled={isCreating}
                  className="w-full sm:w-auto"
                >
                  {isCreating ? (
                    <>
                      <SpinnerGap size={20} className="animate-spin" />
                      Đang lập hồ sơ...
                    </>
                  ) : (
                    "Tạo danh sách việc cần làm & hồ sơ"
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={isDownloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="w-full sm:w-auto"
                >
                  {isDownloadingPdf ? (
                    <>
                      <SpinnerGap size={20} className="animate-spin" />
                      Đang tạo PDF...
                    </>
                  ) : (
                    <>
                      <FilePdf size={20} />
                      Tải hồ sơ PDF
                    </>
                  )}
                </Button>
              </div>
            </form>

            {dossier && (
              <Card>
                <div className="space-y-4 px-(--card-spacing)">
                  <dl className="divide-y text-sm">
                    <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
                      <dt className="text-muted-foreground">Thời gian vàng còn lại</dt>
                      <dd className="font-medium tabular-nums">
                        {dossier.golden_hour_remaining_minutes} phút
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2">
                      <dt className="text-muted-foreground">Công an</dt>
                      <dd className="font-medium tabular-nums">
                        <a
                          href={`tel:${dossier.police_hotline.replace(/\s+/g, "")}`}
                          aria-label={`Gọi ${dossier.police_hotline} (Công an)`}
                          className="inline-flex min-h-11 items-center text-danger underline underline-offset-4"
                        >
                          {dossier.police_hotline}
                        </a>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-2 last:pb-0">
                      <dt className="text-muted-foreground">Mã hồ sơ</dt>
                      <dd className="font-mono text-xs">#{dossier.dossier_id.slice(0, 8)}</dd>
                    </div>
                  </dl>
                  <ul className="space-y-2 text-sm text-foreground">
                    {dossier.steps_vi.map((item: string, idx: number) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-safe" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  {dossier.police_report_draft_vi && (
                    <pre className="whitespace-pre-wrap border-t pt-4 font-sans text-sm leading-relaxed text-foreground">
                      {dossier.police_report_draft_vi}
                    </pre>
                  )}
                </div>
              </Card>
            )}
          </div>
        </li>
      </ol>
    </div>
  );
}

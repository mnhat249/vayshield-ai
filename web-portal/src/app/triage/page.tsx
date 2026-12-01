"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  FileDown,
  Loader2,
  PhoneCall,
  ShieldAlert,
  Siren,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BottomNav } from "@/components/v0-blocks/bottom-nav";
import {
  createGoldenHourDossier,
  downloadGoldenHourPdf,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import {
  SCAM_CHANNEL_LABELS,
  VERIFIED_NAPAS_BANKS,
} from "@/lib/microcopy";
import type {
  GoldenHourDossierRequest,
  GoldenHourDossierResponse,
  ScamChannel,
} from "@/lib/sse-types";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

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

export default function GoldenHourTriagePage() {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const sandboxToken = useVayShieldStore((s) => s.sandboxToken);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const hsmState = useVayShieldStore((s) => s.hsmState);

  const auth: BorrowerAuthOptions = useMemo(
    () => ({
      sandboxToken,
      dailyWageVnd,
      consents,
    }),
    [consents, dailyWageVnd, sandboxToken]
  );

  const [victimBankBin, setVictimBankBin] = useState<string>("970436");
  const [minutesAgo, setMinutesAgo] = useState<number>(10);
  const [scamChannel, setScamChannel] = useState<ScamChannel>("ZALO_OR_OTT");
  const [muleBankBin, setMuleBankBin] = useState<string>("");
  const [muleMaskedAccount, setMuleMaskedAccount] = useState<string>("");

  const [isLoading, setIsLoading] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [dossier, setDossier] = useState<GoldenHourDossierResponse | null>(null);
  const [lastRequest, setLastRequest] = useState<GoldenHourDossierRequest | null>(null);

  const buildPayload = (): GoldenHourDossierRequest => {
    const transferredAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();
    const cleanVictimBin = /^\d{6}$/.test(victimBankBin) ? victimBankBin : null;
    const cleanMuleBin = /^\d{6}$/.test(muleBankBin.trim()) ? muleBankBin.trim() : null;
    return {
      session_id: shieldSessionId,
      victim_bank_bin: cleanVictimBin,
      mule_bank_bin: cleanMuleBin,
      mule_masked_account: muleMaskedAccount.trim() || null,
      transferred_at: transferredAt,
      scam_channel: scamChannel,
    };
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const payload = buildPayload();
    try {
      const res = await createGoldenHourDossier(payload, auth);
      setDossier(res);
      setLastRequest(payload);
      toast.success("Đã tạo xong phương án Cấp cứu 60 Phút Vàng!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa tạo được hồ sơ cấp cứu, hãy thử lại."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!lastRequest) return;
    setIsDownloadingPdf(true);
    try {
      const blob = await downloadGoldenHourPdf(lastRequest, auth);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Don-Trinh-Bao-VayShield-${dossier?.dossier_id.slice(0, 8) ?? "60p"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Đã tải xuống Đơn trình báo Công an (PDF)!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa tải được file PDF, hãy sao chép mẫu đơn bên dưới."
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleCopyDraft = async () => {
    if (!dossier) return;
    try {
      await navigator.clipboard.writeText(dossier.police_report_draft_vi);
      toast.success("Đã sao chép nội dung đơn trình báo!");
    } catch {
      toast.info("Hãy chọn và sao chép văn bản trực tiếp bên dưới.");
    }
  };

  const selectedBankLabel =
    VERIFIED_NAPAS_BANKS.find((b) => b.bin === victimBankBin)?.shortName ??
    "Ngân hàng khác (chưa có trong danh sách)";

  return (
    <div className="min-h-dvh bg-slate-50 pb-24">
      <header className="sticky top-0 z-30 border-b border-red-200 bg-red-700 text-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-base font-bold text-white hover:bg-red-800"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
            <span>Trang chủ</span>
          </Link>
          <div className="flex items-center gap-2 font-extrabold text-base">
            <Siren className="size-5" aria-hidden="true" />
            <span>Cấp cứu 60 Phút Vàng</span>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-2xl space-y-5 px-4 py-5">
        <Alert className="border-red-300 bg-red-50 text-red-950">
          <ShieldAlert className="size-5 text-red-700" aria-hidden="true" />
          <AlertTitle className="text-base font-bold">
            Bình tĩnh — 60 phút đầu là thời gian vàng để ngân hàng hỗ trợ tra soát!
          </AlertTitle>
          <AlertDescription className="text-sm text-red-900">
            Tuyệt đối <strong>KHÔNG</strong> chuyển thêm bất kỳ khoản tiền nào nữa cho dù kẻ xấu hù dọa hay hứa hoàn tiền.
          </AlertDescription>
        </Alert>

        {!dossier ? (
          <Card className="border-2 border-slate-200 bg-white shadow-sm">
            <CardHeader>
              <CardTitle className="text-2xl font-bold text-slate-950">
                Điền nhanh 3 thông tin để lấy số khóa thẻ &amp; đơn Công an
              </CardTitle>
              <CardDescription className="text-base text-slate-700">
                Mất chưa tới 15 giây — không yêu cầu nhập số CCCD hay mật khẩu ngân hàng.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleGenerate} className="space-y-6">
                {/* Bước 1: Ngân hàng nạn nhân */}
                <div className="space-y-2">
                  <Label htmlFor="victim-bank-select" className="text-base font-bold text-slate-950">
                    1. Bạn đã chuyển tiền từ ngân hàng nào?
                  </Label>
                  <Select
                    value={victimBankBin}
                    onValueChange={(val) => setVictimBankBin(val ?? "other")}
                  >
                    <SelectTrigger
                      id="victim-bank-select"
                      className="h-12 w-full text-base font-semibold"
                    >
                      <SelectValue>{selectedBankLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-white">
                      {VERIFIED_NAPAS_BANKS.map((bank) => (
                        <SelectItem
                          key={bank.bin}
                          value={bank.bin}
                          className="py-2.5 text-base"
                        >
                          {bank.shortName} ({bank.hotline})
                        </SelectItem>
                      ))}
                      <SelectItem value="other" className="py-2.5 text-base">
                        Ngân hàng khác (chưa có trong danh sách)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Bước 2: Thời gian chuyển */}
                <div className="space-y-2">
                  <Label className="text-base font-bold text-slate-950">
                    2. Bạn vừa chuyển tiền cách đây khoảng bao lâu?
                  </Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {TIME_PRESETS.map((preset) => {
                      const active = minutesAgo === preset.minutesAgo;
                      return (
                        <Button
                          key={preset.minutesAgo}
                          type="button"
                          variant={active ? "default" : "outline"}
                          onClick={() => setMinutesAgo(preset.minutesAgo)}
                          className={
                            active
                              ? "h-12 bg-slate-950 text-sm font-bold text-white hover:bg-slate-800"
                              : "h-12 border-slate-300 text-sm font-semibold text-slate-900"
                          }
                        >
                          {preset.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {/* Bước 3: Kênh lừa đảo */}
                <div className="space-y-2">
                  <Label className="text-base font-bold text-slate-950">
                    3. Kẻ xấu liên hệ với bạn qua đâu?
                  </Label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {SCAM_CHANNELS.map((ch) => {
                      const active = scamChannel === ch;
                      return (
                        <Button
                          key={ch}
                          type="button"
                          variant={active ? "default" : "outline"}
                          onClick={() => setScamChannel(ch)}
                          className={
                            active
                              ? "h-12 justify-start bg-slate-950 px-3.5 text-left text-sm font-bold text-white hover:bg-slate-800"
                              : "h-12 justify-start border-slate-300 px-3.5 text-left text-sm font-semibold text-slate-900"
                          }
                        >
                          {SCAM_CHANNEL_LABELS[ch]}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                {/* Thông tin tùy chọn về tài khoản nhận tiền */}
                <Accordion className="w-full">
                  <AccordionItem value="optional-mule" className="border-slate-200">
                    <AccordionTrigger className="py-2 text-sm font-bold text-slate-700 hover:no-underline">
                      + Thêm số tài khoản kẻ nhận tiền (không bắt buộc)
                    </AccordionTrigger>
                    <AccordionContent className="space-y-3 pt-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="mule-bank-select" className="text-sm font-bold text-slate-900">
                          Ngân hàng của kẻ nhận tiền
                        </Label>
                        <Select
                          value={muleBankBin || "none"}
                          onValueChange={(v) => setMuleBankBin(v === "none" || !v ? "" : v)}
                        >
                          <SelectTrigger id="mule-bank-select" className="h-12 w-full text-base">
                            <SelectValue>
                              {VERIFIED_NAPAS_BANKS.find((b) => b.bin === muleBankBin)?.shortName ??
                                "Không rõ / Bỏ qua"}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent className="bg-white">
                            <SelectItem value="none" className="text-base">
                              Không rõ / Bỏ qua
                            </SelectItem>
                            {VERIFIED_NAPAS_BANKS.map((bank) => (
                              <SelectItem key={bank.bin} value={bank.bin} className="text-base">
                                {bank.shortName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="mule-acct-input" className="text-sm font-bold text-slate-900">
                          4 số cuối tài khoản kẻ nhận (nếu nhớ)
                        </Label>
                        <Input
                          id="mule-acct-input"
                          value={muleMaskedAccount}
                          onChange={(e) => setMuleMaskedAccount(e.target.value)}
                          placeholder="Ví dụ: ****1234"
                          maxLength={32}
                          className="h-12 text-base"
                        />
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="h-14 w-full rounded-xl bg-red-700 text-lg font-bold text-white shadow-sm hover:bg-red-800"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                      Đang xuất hotline &amp; đơn trình báo...
                    </>
                  ) : (
                    <>
                      <Siren className="mr-2 size-6" aria-hidden="true" />
                      Lấy số khóa thẻ 24/7 &amp; Đơn Công an ngay
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {/* Đồng hồ Giờ Vàng */}
            <Card className="border-2 border-red-400 bg-white shadow-md">
              <CardHeader className="bg-red-50 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge className="bg-red-700 text-white hover:bg-red-700 px-3 py-1 text-sm font-bold">
                    <Clock className="mr-1.5 size-4" aria-hidden="true" />
                    {dossier.golden_hour_remaining_minutes > 0
                      ? `Còn ${dossier.golden_hour_remaining_minutes} phút trong Giờ Vàng`
                      : "Đã quá 60 phút — Vẫn trình báo ngay!"}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDossier(null)}
                    className="text-sm font-semibold text-slate-700"
                  >
                    Chọn lại ngân hàng
                  </Button>
                </div>
                <CardTitle className="mt-2 text-2xl font-extrabold text-red-900">
                  Gọi ngay các số khẩn cấp bên dưới
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3 pt-4">
                {dossier.bank_freeze_hotlines.map((entry, idx) =>
                  entry.verified && entry.hotline ? (
                    <a
                      key={`${entry.bank_bin ?? idx}-${entry.hotline}`}
                      href={`tel:${entry.hotline.replace(/\s+/g, "")}`}
                      className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl bg-red-700 px-4 py-3 text-white shadow-sm hover:bg-red-800"
                    >
                      <div className="flex items-center gap-3">
                        <PhoneCall className="size-6 shrink-0" aria-hidden="true" />
                        <div>
                          <p className="text-base font-extrabold">
                            Gọi khóa thẻ {entry.bank_short_name}
                          </p>
                          <p className="text-sm text-red-100">Tổng đài 24/7 chính thức</p>
                        </div>
                      </div>
                      <span className="font-mono text-lg font-extrabold tabular-nums">
                        {entry.hotline}
                      </span>
                    </a>
                  ) : (
                    <Alert
                      key={`unverified-${idx}`}
                      className="border-amber-300 bg-amber-50 text-amber-950"
                    >
                      <AlertTriangle className="size-5 text-amber-700" aria-hidden="true" />
                      <AlertTitle className="text-base font-bold">
                        {entry.bank_short_name} — Chưa có tổng đài tự động
                      </AlertTitle>
                      <AlertDescription className="text-sm">
                        Hãy lật mặt sau thẻ ATM hoặc mở ứng dụng ngân hàng để gọi đúng số tổng đài CSKH 24/7 chính thức.
                      </AlertDescription>
                    </Alert>
                  )
                )}

                <a
                  href={`tel:${dossier.police_hotline}`}
                  className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border-2 border-red-700 bg-white px-4 py-3 text-red-800 font-extrabold hover:bg-red-50"
                >
                  <span className="flex items-center gap-2.5 text-base">
                    <PhoneCall className="size-5" aria-hidden="true" />
                    Gọi đường dây nóng Công an khẩn cấp
                  </span>
                  <span className="font-mono text-xl">{dossier.police_hotline}</span>
                </a>

                <Button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => void handleDownloadPdf()}
                  className="h-14 w-full rounded-xl bg-slate-950 text-base font-bold text-white hover:bg-slate-800"
                >
                  {isDownloadingPdf ? (
                    <>
                      <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                      Đang tạo tệp PDF...
                    </>
                  ) : (
                    <>
                      <FileDown className="mr-2 size-5" aria-hidden="true" />
                      Tải Đơn Trình Báo Công An (PDF)
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Các bước cần làm ngay */}
            <Card className="border border-slate-200 bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg font-bold text-slate-950">
                  Các bước cần làm ngay lúc này
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ol className="space-y-2.5">
                  {dossier.steps_vi.map((step, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-base text-slate-900"
                    >
                      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>

            {/* Bản nháp đơn trình báo */}
            <Card className="border border-slate-200 bg-white">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <CardTitle className="text-lg font-bold text-slate-950">
                  Nội dung đơn trình báo soạn sẵn
                </CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyDraft()}
                  className="h-10 font-bold"
                >
                  <Copy className="mr-1.5 size-4" aria-hidden="true" />
                  Sao chép
                </Button>
              </CardHeader>
              <CardContent>
                <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-900">
                  {dossier.police_report_draft_vi}
                </pre>
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      <BottomNav
        activeTab="triage"
        shieldArmed={Boolean(shieldSessionId) && hsmState !== "S0_IDLE"}
      />
    </div>
  );
}

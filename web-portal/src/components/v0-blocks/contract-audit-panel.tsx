"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useDropzone } from "react-dropzone";
import { NumericFormat } from "react-number-format";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  Loader2,
  Mic,
  OctagonAlert,
  PencilLine,
  PhoneCall,
  RefreshCw,
  Scale,
  ShieldCheck,
  Siren,
  Square,
  TriangleAlert,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import type { ContractAuditState } from "@/hooks/useSseContractAudit";
import {
  SCAN_PHASE_STEPS,
  VERDICT_COPY,
  type TrafficTone,
} from "@/lib/microcopy";
import type { RecalculateRequest } from "@/lib/sse-types";
import {
  formatDaysToVietnamese,
  formatVnd,
  vndToVietnameseWords,
} from "@/lib/vnd-words";

interface ContractAuditPanelProps {
  auditState: ContractAuditState;
  dailyWageVnd: number;
  voiceAutoPlay: boolean;
  isSpeaking: boolean;
  blockedAutoplay: boolean;
  onRunAudit: (
    files: File[],
    options?: {
      captureSource?: "SCREENSHOT" | "CAMERA" | "SHARE_INTENT" | "GALLERY" | "SANDBOX_SAMPLE";
      sandboxSampleId?: string | null;
    }
  ) => Promise<void>;
  onRetry: () => Promise<void>;
  onReset: () => void;
  onRecalculate: (auditId: string, payload: RecalculateRequest) => Promise<unknown>;
  onOpenVoiceDrawer: () => void;
  onGoToShieldTab: () => void;
  onSpeak: (textVi: string, options?: { force?: boolean }) => Promise<void>;
  onStopSpeak: () => void;
}

const ROLLOVER_CHART_CONFIG: ChartConfig = {
  repayVnd: {
    label: "Tổng phải trả (VND)",
    color: "#dc2626",
  },
  netVnd: {
    label: "Tiền thực nhận (VND)",
    color: "#0f766e",
  },
};

function toneCardStyles(tone: TrafficTone): {
  border: string;
  headerBg: string;
  badge: string;
  accentText: string;
} {
  switch (tone) {
    case "red":
      return {
        border: "border-red-400 ring-2 ring-red-100",
        headerBg: "bg-red-50",
        badge: "bg-red-700 text-white hover:bg-red-700",
        accentText: "text-red-800",
      };
    case "orange":
      return {
        border: "border-orange-400 ring-2 ring-orange-100",
        headerBg: "bg-orange-50",
        badge: "bg-orange-700 text-white hover:bg-orange-700",
        accentText: "text-orange-900",
      };
    case "amber":
      return {
        border: "border-amber-400 ring-2 ring-amber-100",
        headerBg: "bg-amber-50",
        badge: "bg-amber-700 text-white hover:bg-amber-700",
        accentText: "text-amber-900",
      };
    case "green":
      return {
        border: "border-emerald-400 ring-2 ring-emerald-100",
        headerBg: "bg-emerald-50",
        badge: "bg-emerald-700 text-white hover:bg-emerald-700",
        accentText: "text-emerald-900",
      };
  }
}

function ToneIcon({ tone }: { tone: TrafficTone }) {
  if (tone === "red") {
    return <OctagonAlert className="size-8 shrink-0 text-red-700" aria-hidden="true" />;
  }
  if (tone === "green") {
    return <ShieldCheck className="size-8 shrink-0 text-emerald-700" aria-hidden="true" />;
  }
  return <TriangleAlert className="size-8 shrink-0 text-amber-700" aria-hidden="true" />;
}

export function ContractAuditPanel({
  auditState,
  dailyWageVnd,
  voiceAutoPlay,
  isSpeaking,
  blockedAutoplay,
  onRunAudit,
  onRetry,
  onReset,
  onRecalculate,
  onOpenVoiceDrawer,
  onGoToShieldTab,
  onSpeak,
  onStopSpeak,
}: ContractAuditPanelProps) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [isInAppWebView, setIsInAppWebView] = useState(false);

  // Dải sửa 3 con số xác nhận (Progressive Disclosure)
  const [netDisbursed, setNetDisbursed] = useState<number | undefined>(undefined);
  const [totalRepayment, setTotalRepayment] = useState<number | undefined>(undefined);
  const [tenureDays, setTenureDays] = useState<number | undefined>(30);
  const [formError, setFormError] = useState<string | null>(null);
  const [openAccordions, setOpenAccordions] = useState<string[]>([]);

  // Phát hiện Zalo / Facebook / Messenger In-App WebView (EC-UX04)
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const ua = navigator.userAgent || "";
    if (/Zalo|FBAN|FBAV|Messenger/i.test(ua)) {
      setIsInAppWebView(true);
    }
  }, []);

  // Quản lý URL preview ảnh gọn gàng, tránh rò rỉ bộ nhớ
  useEffect(() => {
    const urls = selectedFiles.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [selectedFiles]);

  // Điền sẵn số thực nhận từ SSE pha 3 (không bịa total_repayment hay tenure_days nếu SSE không trả)
  useEffect(() => {
    if (auditState.fields?.net_disbursed_vnd) {
      setNetDisbursed(auditState.fields.net_disbursed_vnd);
    } else if (auditState.fields?.nominal_principal_vnd) {
      setNetDisbursed(auditState.fields.nominal_principal_vnd);
    }
  }, [auditState.fields]);

  // Tự mở dải sửa 3 ô nếu phán quyết thiếu trang (V_AMBER_INCOMPLETE_DOC) & tự phát giọng đọc
  useEffect(() => {
    const verdict = auditState.result?.verdict;
    if (!verdict) return;

    const pres = VERDICT_COPY[verdict.verdict_code];
    if (pres?.shouldAutoExpandEditStrip) {
      setOpenAccordions((prev) =>
        prev.includes("edit-strip") ? prev : ["edit-strip", ...prev]
      );
    }

    if (voiceAutoPlay && verdict.tts_voice_script) {
      void onSpeak(verdict.tts_voice_script);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auditState.result?.auditId, auditState.result?.recalculated]);

  const addFiles = useCallback((incoming: File[]) => {
    const imageFiles = incoming.filter(
      (f) =>
        f.type.startsWith("image/") ||
        /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name)
    );
    if (imageFiles.length === 0) {
      toast.error("Vui lòng chọn tệp ảnh hợp đồng hoặc ảnh chụp tin nhắn vay.");
      return;
    }
    setSelectedFiles((prev) => {
      const merged = [...prev, ...imageFiles].slice(0, 4);
      if (prev.length + imageFiles.length > 4) {
        toast.info("Tối đa 4 ảnh mỗi lần kiểm tra.");
      }
      return merged;
    });
  }, []);

  // Hỗ trợ dán ảnh trực tiếp bằng Ctrl+V / Cmd+V (EC-UX18)
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (auditState.status !== "idle") return;
      const items = event.clipboardData?.items;
      if (!items) return;
      const pasted: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) pasted.push(file);
        }
      }
      if (pasted.length > 0) {
        addFiles(pasted);
        toast.success(`Đã dán ${pasted.length} ảnh từ bộ nhớ tạm.`);
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addFiles, auditState.status]);

  const { getRootProps, getInputProps, isDragActive, open: openFileDialog } = useDropzone({
    onDrop: addFiles,
    accept: {
      "image/jpeg": [".jpg", ".jpeg"],
      "image/png": [".png"],
      "image/webp": [".webp"],
      "image/heic": [".heic", ".heif"],
    },
    maxFiles: 4,
    noClick: true,
    disabled: auditState.status === "sanitizing" || auditState.status === "streaming",
  });

  const handleStartScan = async () => {
    if (selectedFiles.length === 0) {
      openFileDialog();
      return;
    }
    await onRunAudit(selectedFiles, { captureSource: "GALLERY" });
  };

  const handleRecalculateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const targetAuditId = auditState.result?.auditId || auditState.auditId;
    if (!targetAuditId) {
      setFormError("Chưa có phiên kiểm tra. Hãy bấm 'Nói hoặc gõ 3 con số' để tính mới.");
      return;
    }
    if (!netDisbursed || netDisbursed <= 0) {
      setFormError("Vui lòng nhập số tiền thực nhận về tay lớn hơn 0.");
      return;
    }
    if (!totalRepayment || totalRepayment <= 0) {
      setFormError("Vui lòng nhập tổng số tiền bạn phải trả lại.");
      return;
    }
    if (totalRepayment < netDisbursed) {
      setFormError("Tổng số tiền phải trả thường không nhỏ hơn số tiền thực nhận. Hãy kiểm tra lại nhé.");
      return;
    }
    if (!tenureDays || tenureDays < 1 || tenureDays > 3650) {
      setFormError("Số ngày vay cần nằm trong khoảng từ 1 đến 3.650 ngày.");
      return;
    }

    try {
      await onRecalculate(targetAuditId, {
        net_disbursed_vnd: Math.round(netDisbursed),
        nominal_principal_vnd: auditState.fields?.nominal_principal_vnd ?? Math.round(netDisbursed),
        total_repayment_vnd: Math.round(totalRepayment),
        tenure_days: Math.round(tenureDays),
        deducted_fees_vnd: 0,
        upfront_fee_amount_vnd: auditState.fields?.upfront_fee_amount_vnd ?? 0,
        repayment_regimes: [],
        edited_fields: ["net_disbursed_vnd", "total_repayment_vnd", "tenure_days"],
      });
      toast.success("Đã tính lại chính xác theo số bạn xác nhận!");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Chưa tính lại được, hãy thử lại.");
    }
  };

  // Dữ liệu biểu đồ Xoáy nợ 3 chu kỳ (30 - 60 - 90 ngày) cho Recharts
  const rolloverData = useMemo(() => {
    const verdict = auditState.result?.verdict;
    const apr = verdict?.apr_vn_365 ?? verdict?.apr_max_bound;
    const baseNet =
      netDisbursed ||
      auditState.fields?.net_disbursed_vnd ||
      auditState.fields?.nominal_principal_vnd ||
      10_000_000;
    if (apr == null || !Number.isFinite(apr) || apr <= 0 || baseNet <= 0) {
      return null;
    }
    const cycleRate = Math.min(2.5, (apr / 100) * (30 / 365));
    const c1 = Math.round(baseNet * (1 + cycleRate));
    const c2 = Math.round(c1 * (1 + cycleRate));
    const c3 = Math.round(c2 * (1 + cycleRate));
    return [
      { cycle: "Chu kỳ 1 (30 ngày)", netVnd: baseNet, repayVnd: c1 },
      { cycle: "Chu kỳ 2 (60 ngày)", netVnd: baseNet, repayVnd: c2 },
      { cycle: "Chu kỳ 3 (90 ngày)", netVnd: baseNet, repayVnd: c3 },
    ];
  }, [auditState.fields, auditState.result?.verdict, netDisbursed]);

  const isScanning =
    auditState.status === "sanitizing" || auditState.status === "streaming";

  return (
    <div className="space-y-4">
      {/* Cảnh báo In-App WebView Zalo/Messenger (EC-UX04) */}
      {isInAppWebView && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-950">
          <AlertTriangle className="size-5 text-amber-700" aria-hidden="true" />
          <AlertTitle className="text-base font-bold">
            Bạn đang mở trong trình duyệt Zalo / Messenger
          </AlertTitle>
          <AlertDescription className="text-sm text-amber-900">
            Bạn vẫn kiểm tra ảnh bình thường tại đây. Để bật giọng nói và báo động khẩn mượt nhất, hãy bấm dấu 3 chấm góc trên rồi chọn <strong>Mở bằng Chrome / Safari</strong>.
          </AlertDescription>
        </Alert>
      )}

      {/* BƯỚC 1: MÀN HÌNH CHÍNH TỐI GIẢN (Intent-First Home — 1 nút chính lớn nhất) */}
      {auditState.status === "idle" && (
        <>
          <Card
            {...getRootProps()}
            className={`border-2 transition-colors bg-white shadow-sm ${
              isDragActive
                ? "border-emerald-600 bg-emerald-50/50"
                : "border-slate-200 hover:border-emerald-400"
            }`}
          >
            <input
              {...getInputProps()}
              aria-label="Chọn ảnh hợp đồng hoặc tin nhắn vay"
            />
            <CardHeader className="pb-3">
              <CardTitle className="text-2xl font-bold text-slate-950 leading-snug">
                Kiểm tra hợp đồng vay trước khi ký
              </CardTitle>
              <CardDescription className="text-base text-slate-700">
                Chọn 1–4 ảnh chụp màn hình hợp đồng hoặc đoạn chat Zalo — trợ lý chỉ ra phí ẩn &amp; lãi thật trong 3 giây.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {selectedFiles.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                  <div className="mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                    <Camera className="size-7" aria-hidden="true" />
                  </div>
                  <p className="text-base font-semibold text-slate-900">
                    Chụp hoặc chọn ảnh từ điện thoại (hỗ trợ ảnh iPhone)
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Trên máy tính có thể kéo thả ảnh vào đây hoặc bấm <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-mono">Ctrl+V</kbd> để dán ảnh
                  </p>
                  <Button
                    type="button"
                    onClick={openFileDialog}
                    className="mt-5 h-14 w-full max-w-md rounded-xl bg-emerald-700 text-lg font-bold text-white shadow-sm hover:bg-emerald-800"
                  >
                    <Upload className="mr-2 size-6" aria-hidden="true" />
                    Chụp / Chọn ảnh hợp đồng ngay
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-base font-semibold text-slate-900">
                      Đã chọn {selectedFiles.length}/4 ảnh:
                    </p>
                    {selectedFiles.length < 4 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-10 text-sm font-semibold"
                        onClick={openFileDialog}
                      >
                        + Thêm ảnh trang sau
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {previews.map((url, idx) => (
                      <div
                        key={`${selectedFiles[idx]?.name}-${idx}`}
                        className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      >
                        <AspectRatio ratio={3 / 4}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={`Ảnh hợp đồng ${idx + 1}`}
                            className="size-full object-cover"
                          />
                        </AspectRatio>
                        <button
                          type="button"
                          aria-label={`Bỏ ảnh ${idx + 1}`}
                          onClick={() =>
                            setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-full bg-slate-950/80 text-white hover:bg-red-700"
                        >
                          <X className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <Button
                    type="button"
                    onClick={() => void handleStartScan()}
                    className="h-14 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white shadow-sm hover:bg-emerald-800"
                  >
                    <ShieldCheck className="mr-2 size-6" aria-hidden="true" />
                    Bắt đầu kiểm tra ({selectedFiles.length} ảnh)
                  </Button>
                </div>
              )}

              {/* Lối vào phụ nổi bật cho App chặn chụp ảnh */}
              <Button
                type="button"
                variant="outline"
                onClick={onOpenVoiceDrawer}
                className="h-14 w-full rounded-xl border-2 border-slate-300 bg-white text-base font-bold text-slate-900 hover:bg-slate-100"
              >
                <Mic className="mr-2 size-5 text-emerald-700" aria-hidden="true" />
                App vay chặn chụp ảnh? Bấm nói hoặc gõ 3 con số
              </Button>
            </CardContent>
          </Card>

          {/* 2 thẻ tình huống gọn phía dưới — rõ ràng, không gây rối */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={onGoToShieldTab}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-colors hover:border-emerald-400 hover:bg-emerald-50/40 focus-visible:outline-2 focus-visible:outline-slate-950"
            >
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <ShieldCheck className="size-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-base font-bold text-slate-950">
                  Bật Khiên 24h &amp; Nhờ người thân
                </p>
                <p className="mt-0.5 text-sm text-slate-600">
                  Bảo vệ sau khi nhận tiền vay, chặn kẻ xấu gọi điện dụ chuyển tiền.
                </p>
              </div>
            </button>

            <Link
              href="/triage"
              className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50/60 p-4 text-left shadow-xs transition-colors hover:border-red-400 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-800"
            >
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <Siren className="size-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-base font-bold text-red-950">
                  Đã lỡ chuyển tiền? Cấp cứu 60 Phút Vàng
                </p>
                <p className="mt-0.5 text-sm text-red-900/90">
                  Gọi thẳng tổng đài khóa thẻ 18 ngân hàng &amp; xuất đơn Công an ngay.
                </p>
              </div>
            </Link>
          </div>
        </>
      )}

      {/* BƯỚC 2: TRỢ LÝ ĐANG ĐỌC — 5 DẤU TICK TIẾNG VIỆT ĐỜI THƯỜNG */}
      {isScanning && (
        <Card className="border-2 border-emerald-200 bg-white shadow-sm">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Loader2 className="size-7 animate-spin text-emerald-700" aria-hidden="true" />
              <div>
                <CardTitle className="text-xl font-bold text-slate-950">
                  Trợ lý đang đọc hợp đồng của bạn...
                </CardTitle>
                <CardDescription className="text-base text-slate-700">
                  Thường chỉ mất 1–4 giây. Vui lòng giữ màn hình này nhé.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress
              value={Math.max(12, auditState.completedStepCount * 20)}
              aria-label="Tiến độ kiểm tra hợp đồng"
              className="h-3"
            />
            <ol className="space-y-2.5" aria-live="polite">
              {SCAN_PHASE_STEPS.map((step, index) => {
                const done = auditState.completedStepCount > index;
                const active = auditState.completedStepCount === index;
                return (
                  <li
                    key={step.key}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-base ${
                      done
                        ? "bg-emerald-50 font-semibold text-emerald-950"
                        : active
                          ? "bg-slate-100 font-semibold text-slate-950"
                          : "text-slate-500"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : active ? (
                      <Loader2 className="size-5 shrink-0 animate-spin text-slate-700" aria-hidden="true" />
                    ) : (
                      <span
                        className="flex size-5 shrink-0 items-center justify-center rounded-full border border-slate-300 text-xs"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                    )}
                    <span>{step.label}</span>
                  </li>
                );
              })}
            </ol>

            {auditState.sanitized && !auditState.sanitized.blur_ok && (
              <Alert className="border-amber-300 bg-amber-50 text-amber-950">
                <FileWarning className="size-5 text-amber-700" aria-hidden="true" />
                <AlertTitle className="text-base font-bold">Ảnh hơi mờ</AlertTitle>
                <AlertDescription className="text-sm">
                  Trợ lý vẫn cố đọc giúp bạn; lát nữa bạn nhớ kiểm tra lại 3 con số ở bước kết quả nhé.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      {/* BƯỚC 4: PHỤC HỒI LỖI (EC-UX23 — giữ nguyên ảnh đã chọn + 3 lựa chọn phục hồi) */}
      {auditState.status === "error" && (
        <Card className="border-2 border-amber-300 bg-white shadow-sm">
          <CardHeader>
            <div className="flex items-start gap-3">
              <TriangleAlert className="mt-0.5 size-7 shrink-0 text-amber-700" aria-hidden="true" />
              <div>
                <CardTitle className="text-xl font-bold text-slate-950">
                  Chưa đọc xong ảnh — bạn vẫn tính được ngay
                </CardTitle>
                <CardDescription className="mt-1 text-base text-slate-700">
                  {auditState.errorMessage ||
                    "Kết nối tạm bận. Ảnh bạn chọn vẫn được giữ nguyên bên dưới."}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button
                type="button"
                onClick={() => void onRetry()}
                className="h-14 rounded-xl bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
              >
                <RefreshCw className="mr-2 size-5" aria-hidden="true" />
                Thử đọc lại ảnh ngay
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onOpenVoiceDrawer}
                className="h-14 rounded-xl border-2 border-slate-300 text-base font-bold text-slate-950"
              >
                <Mic className="mr-2 size-5 text-emerald-700" aria-hidden="true" />
                Tự gõ hoặc nói 3 con số
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={onReset}
              className="h-11 w-full text-sm font-semibold text-slate-700"
            >
              Chọn lại ảnh khác rõ nét hơn
            </Button>
          </CardContent>
        </Card>
      )}

      {/* BƯỚC 3: THẺ KẾT QUẢ ĐÈN GIAO THÔNG (Progressive Disclosure) */}
      {auditState.status === "done" && auditState.result && (() => {
        const { verdict, vietqr, fields, recalculated, computedInMs } = auditState.result;
        const pres =
          VERDICT_COPY[verdict.verdict_code] ?? VERDICT_COPY.V_AMBER_INCOMPLETE_DOC;
        const styles = toneCardStyles(pres.tone);
        const isInfiniteAdvanceFee =
          verdict.kernel_signal === "INFINITE_APR_ADVANCE_FEE_SCAM";
        const aprDisplay = isInfiniteAdvanceFee
          ? "Lừa đảo phí trước (không có lãi hợp lệ)"
          : verdict.apr_vn_365 != null
            ? `${Math.round(verdict.apr_vn_365).toLocaleString("vi-VN")}% / năm`
            : verdict.apr_min_bound != null && verdict.apr_max_bound != null
              ? `${Math.round(verdict.apr_min_bound)}% – ${Math.round(verdict.apr_max_bound)}% / năm`
              : "Cần bổ sung đủ 3 con số";

        return (
          <Card className={`overflow-hidden border-2 bg-white shadow-md ${styles.border}`}>
            <CardHeader className={`${styles.headerBg} pb-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge className={`${styles.badge} px-3 py-1 text-sm font-bold`}>
                  {pres.badgeLabel}
                </Badge>
                {recalculated && (
                  <Badge variant="outline" className="border-slate-400 bg-white text-slate-900 text-xs font-semibold">
                    Đã tính lại theo số bạn xác nhận
                    {computedInMs != null ? ` (${Math.round(computedInMs)}ms)` : ""}
                  </Badge>
                )}
              </div>

              <div className="mt-3 flex items-start gap-3">
                <ToneIcon tone={pres.tone} />
                <div className="space-y-1">
                  <CardTitle className={`text-2xl font-extrabold leading-tight ${styles.accentText}`}>
                    {verdict.headline_vi || pres.plainTitle}
                  </CardTitle>
                  <p className="text-base text-slate-900 leading-relaxed">
                    {pres.plainAdvice}
                  </p>
                </div>
              </div>

              {/* Nút phát / dừng giọng nói Tiếng Việt (EC-UX15) */}
              {verdict.tts_voice_script && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      isSpeaking
                        ? onStopSpeak()
                        : void onSpeak(verdict.tts_voice_script, { force: true })
                    }
                    className="h-11 rounded-xl border-slate-300 bg-white px-4 text-base font-bold text-slate-950 hover:bg-slate-100"
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="mr-2 size-4 fill-slate-950" aria-hidden="true" />
                        Dừng đọc
                      </>
                    ) : (
                      <>
                        <Volume2 className="mr-2 size-5 text-emerald-700" aria-hidden="true" />
                        {blockedAutoplay ? "Bấm để nghe giải thích" : "Nghe lại lời giải thích"}
                      </>
                    )}
                  </Button>
                </div>
              )}
            </CardHeader>

            <CardContent className="space-y-5 pt-5">
              {/* 2 chỉ số trọng tâm quy đổi ra đời thường */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm font-medium text-slate-600">
                    Chi phí lãi thực tế quy ra năm
                  </p>
                  <p className={`mt-1 text-2xl font-extrabold tabular-nums ${styles.accentText}`}>
                    {aprDisplay}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Trần Bộ luật Dân sự cho vay ngoài ngân hàng: 20%/năm
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm font-medium text-slate-600">
                    Tiền lãi &amp; phí tương đương
                  </p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-950">
                    {verdict.lost_workdays != null
                      ? `${verdict.lost_workdays.toFixed(1).replace(".0", "")} ngày công`
                      : "Chưa tính đủ số"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Tính theo thu nhập {formatVnd(dailyWageVnd)}/ngày công của bạn
                  </p>
                </div>
              </div>

              {/* Cảnh báo nếu phát hiện mã QR tài khoản nhận tiền đáng ngờ */}
              {vietqr?.found && (
                <Alert
                  className={
                    vietqr.mule_quorum_hit
                      ? "border-red-400 bg-red-50 text-red-950"
                      : "border-slate-300 bg-slate-50 text-slate-900"
                  }
                >
                  <AlertTriangle
                    className={`size-5 ${vietqr.mule_quorum_hit ? "text-red-700" : "text-slate-700"}`}
                    aria-hidden="true"
                  />
                  <AlertTitle className="text-base font-bold">
                    {vietqr.mule_quorum_hit
                      ? "Phát hiện mã QR trùng tài khoản đã bị nhiều người báo lừa đảo!"
                      : "Phát hiện mã QR yêu cầu chuyển tiền trong ảnh"}
                  </AlertTitle>
                  <AlertDescription className="text-sm">
                    Số tài khoản đích: <strong className="font-mono">{vietqr.masked_account ?? "Đã ẩn"}</strong>
                    {vietqr.preset_amount_vnd
                      ? ` · Số tiền yêu cầu chuyển: ${formatVnd(vietqr.preset_amount_vnd)}`
                      : ""}
                    . Tuyệt đối không quét mã chuyển tiền trước khi nhận giải ngân.
                  </AlertDescription>
                </Alert>
              )}

              {/* 1 NÚT HÀNH ĐỘNG TIẾP THEO PHÙ HỢP NHẤT THEO MÀU (No Dead Ends) */}
              <div className="space-y-2.5">
                {pres.primaryActionKind === "call_official_hotline" &&
                verdict.official_hotline_verify ? (
                  <a
                    href={`tel:${verdict.official_hotline_verify.replace(/\s+/g, "")}`}
                    className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-center text-base font-bold text-white shadow-sm hover:bg-red-800"
                  >
                    <PhoneCall className="size-5 shrink-0" aria-hidden="true" />
                    <span>
                      Gọi tổng đài thật: {verdict.official_hotline_verify}
                    </span>
                  </a>
                ) : pres.primaryActionKind === "stop_and_triage" ? (
                  <Link
                    href="/triage"
                    className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-center text-base font-bold text-white shadow-sm hover:bg-red-800"
                  >
                    <Siren className="size-5 shrink-0" aria-hidden="true" />
                    <span>{pres.primaryActionLabel}</span>
                  </Link>
                ) : pres.primaryActionKind === "fill_missing_fields" ? (
                  <Button
                    type="button"
                    onClick={() =>
                      setOpenAccordions((prev) =>
                        prev.includes("edit-strip") ? prev : ["edit-strip", ...prev]
                      )
                    }
                    className="h-14 w-full rounded-xl bg-amber-600 text-base font-bold text-white hover:bg-amber-700"
                  >
                    <PencilLine className="mr-2 size-5" aria-hidden="true" />
                    {pres.primaryActionLabel}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={onGoToShieldTab}
                    className="h-14 w-full rounded-xl bg-emerald-700 text-base font-bold text-white hover:bg-emerald-800"
                  >
                    <ShieldCheck className="mr-2 size-5" aria-hidden="true" />
                    {pres.primaryActionLabel}
                  </Button>
                )}
              </div>

              <Separator />

              {/* PROGRESSIVE DISCLOSURE: Các chi tiết nâng cao nằm gọn trong Accordion */}
              <Accordion
                multiple
                value={openAccordions}
                onValueChange={(next) => setOpenAccordions(next as string[])}
                className="w-full"
              >
                {/* 1. Dải sửa nhanh 3 con số (<15ms, 0 LLM) */}
                <AccordionItem value="edit-strip" className="border-slate-200">
                  <AccordionTrigger className="py-3.5 text-base font-bold text-slate-950 hover:no-underline">
                    <span className="flex items-center gap-2">
                      <PencilLine className="size-5 text-emerald-700" aria-hidden="true" />
                      Thấy số chưa đúng? Sửa nhanh 3 con số &amp; tính lại ngay
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pt-2 pb-4">
                    <form onSubmit={handleRecalculateSubmit} className="space-y-4">
                      {fields?.claimed_lender && (
                        <p className="text-sm text-slate-600">
                          Đơn vị ghi trên ảnh: <strong>{fields.claimed_lender}</strong>
                        </p>
                      )}
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="recalc-net" className="text-sm font-bold text-slate-900">
                            Tiền thực nhận về tay (VND)
                          </Label>
                          <NumericFormat
                            id="recalc-net"
                            customInput={Input}
                            value={netDisbursed ?? ""}
                            thousandSeparator="."
                            decimalSeparator=","
                            allowNegative={false}
                            decimalScale={0}
                            inputMode="numeric"
                            placeholder="Ví dụ: 8.500.000"
                            className="h-12 text-base font-semibold tabular-nums"
                            onValueChange={(v) => setNetDisbursed(v.floatValue)}
                          />
                          <p className="text-xs text-slate-600 min-h-4">
                            {netDisbursed ? vndToVietnameseWords(netDisbursed) : "Số tiền thực tế vào tài khoản"}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="recalc-total" className="text-sm font-bold text-slate-900">
                            Tổng tiền phải trả lại (VND)
                          </Label>
                          <NumericFormat
                            id="recalc-total"
                            customInput={Input}
                            value={totalRepayment ?? ""}
                            thousandSeparator="."
                            decimalSeparator=","
                            allowNegative={false}
                            decimalScale={0}
                            inputMode="numeric"
                            placeholder="Ví dụ: 12.000.000"
                            className="h-12 text-base font-semibold tabular-nums"
                            onValueChange={(v) => setTotalRepayment(v.floatValue)}
                          />
                          <p className="text-xs text-slate-600 min-h-4">
                            {totalRepayment ? vndToVietnameseWords(totalRepayment) : "Tổng cả gốc, lãi và phí"}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="recalc-days" className="text-sm font-bold text-slate-900">
                            Thời gian vay (số ngày)
                          </Label>
                          <NumericFormat
                            id="recalc-days"
                            customInput={Input}
                            value={tenureDays ?? ""}
                            allowNegative={false}
                            decimalScale={0}
                            inputMode="numeric"
                            placeholder="Ví dụ: 30"
                            className="h-12 text-base font-semibold tabular-nums"
                            onValueChange={(v) => setTenureDays(v.floatValue)}
                          />
                          <p className="text-xs text-slate-600 min-h-4">
                            {formatDaysToVietnamese(tenureDays)}
                          </p>
                        </div>
                      </div>

                      {formError && (
                        <p role="alert" className="text-sm font-semibold text-red-700">
                          {formError}
                        </p>
                      )}

                      <Button
                        type="submit"
                        disabled={auditState.isRecalculating}
                        className="h-12 w-full rounded-xl bg-slate-950 text-base font-bold text-white hover:bg-slate-800"
                      >
                        {auditState.isRecalculating ? (
                          <>
                            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                            Đang tính lại...
                          </>
                        ) : (
                          "Tính lại lãi thực tế ngay"
                        )}
                      </Button>
                    </form>
                  </AccordionContent>
                </AccordionItem>

                {/* 2. Biểu đồ Xoáy nợ 3 chu kỳ (Shadcn ChartContainer + Recharts BarChart) */}
                {rolloverData && (
                  <AccordionItem value="rollover-chart" className="border-slate-200">
                    <AccordionTrigger className="py-3.5 text-base font-bold text-slate-950 hover:no-underline">
                      <span>Xem minh họa nợ phình to nếu gia hạn 30 – 60 – 90 ngày</span>
                    </AccordionTrigger>
                    <AccordionContent className="pt-2 pb-4 space-y-2">
                      <p className="text-sm text-slate-700">
                        Nếu đến hạn chưa có tiền trả và bị ép vay xoay vòng, tổng số nợ sẽ tăng nhanh như biểu đồ bên dưới:
                      </p>
                      <ChartContainer
                        config={ROLLOVER_CHART_CONFIG}
                        className="h-[220px] w-full"
                      >
                        <BarChart data={rolloverData} margin={{ top: 8, right: 8, left: 4, bottom: 4 }}>
                          <CartesianGrid vertical={false} strokeDasharray="3 3" />
                          <XAxis dataKey="cycle" tickLine={false} axisLine={false} fontSize={12} />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            fontSize={12}
                            tickFormatter={(val: number) => `${Math.round(val / 1_000_000)}tr`}
                          />
                          <ChartTooltip
                            content={
                              <ChartTooltipContent
                                formatter={(value) => formatVnd(Number(value))}
                              />
                            }
                          />
                          <Bar dataKey="netVnd" fill="var(--color-netVnd)" radius={[6, 6, 0, 0]} />
                          <Bar dataKey="repayVnd" fill="var(--color-repayVnd)" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ChartContainer>
                    </AccordionContent>
                  </AccordionItem>
                )}

                {/* 3. Căn cứ pháp lý Việt Nam */}
                {(verdict.cited_clauses?.length ?? 0) > 0 && (
                  <AccordionItem value="legal-clauses" className="border-slate-200">
                    <AccordionTrigger className="py-3.5 text-base font-bold text-slate-950 hover:no-underline">
                      <span className="flex items-center gap-2">
                        <Scale className="size-5 text-slate-700" aria-hidden="true" />
                        Căn cứ pháp lý Việt Nam ({verdict.cited_clauses?.length ?? 0} điều khoản)
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="pt-2 pb-4">
                      <ul className="space-y-2">
                        {(verdict.cited_clauses ?? []).map((clause) => (
                          <li
                            key={clause.code}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900"
                          >
                            <p className="font-bold text-slate-950">{clause.title}</p>
                            <p className="mt-0.5 font-mono text-xs text-slate-600">{clause.code}</p>
                          </li>
                        ))}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                )}
              </Accordion>
            </CardContent>

            <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSelectedFiles([]);
                  onStopSpeak();
                  onReset();
                }}
                className="h-11 rounded-xl font-bold text-slate-900"
              >
                <RefreshCw className="mr-2 size-4" aria-hidden="true" />
                Kiểm tra hợp đồng khác
              </Button>
              <Link
                href="/guardian"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
              >
                Mở trang Người thân bảo hộ
                <ExternalLink className="size-4" aria-hidden="true" />
              </Link>
            </CardFooter>
          </Card>
        );
      })()}
    </div>
  );
}

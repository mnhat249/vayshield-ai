"use client";

import { useEffect, useRef, useState } from "react";
import { NumericFormat } from "react-number-format";
import { toast } from "sonner";
import {
  Calculator,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  submitVoiceTerms,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import type { VoiceTermsResponse } from "@/lib/sse-types";
import {
  formatDaysToVietnamese,
  formatVnd,
  vndToVietnameseWords,
} from "@/lib/vnd-words";

interface VoiceTermsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  auth: BorrowerAuthOptions;
  onResultReady: (res: VoiceTermsResponse) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SAMPLE_VOICE_PHRASE =
  "Mượn 10 củ, thực nhận 8 củ rưỡi, góp 30 ngày trả 12 củ";

/**
 * Ngăn kéo Đọc miệng / Gõ 3 con số (`POST /api/v1/audits/voice-terms`, File 5 v4.0 §2.1 & R10).
 * Dành cho trường hợp ứng dụng vay bật FLAG_SECURE chặn chụp ảnh màn hình hoặc người dùng thích nói tự nhiên.
 */
export function VoiceTermsDrawer({
  open,
  onOpenChange,
  auth,
  onResultReady,
}: VoiceTermsDrawerProps) {
  const [mode, setMode] = useState<"voice" | "manual">("voice");
  const [transcript, setTranscript] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [slangPreview, setSlangPreview] = useState<
    NonNullable<VoiceTermsResponse["slang_tokens"]>
  >([]);

  // Tab gõ nhanh 3 con số
  const [netReceived, setNetReceived] = useState<number | undefined>(undefined);
  const [totalRepay, setTotalRepay] = useState<number | undefined>(undefined);
  const [days, setDays] = useState<number | undefined>(30);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!open) {
      recognitionRef.current?.stop();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      setIsRecording(false);
    }
  }, [open]);

  const startVoiceCapture = async () => {
    setErrorMsg(null);
    setRecordedBlob(null);

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = "vi-VN";
        rec.continuous = false;
        rec.interimResults = true;
        rec.onresult = (event) => {
          const texts: string[] = [];
          for (let i = 0; i < event.results.length; i += 1) {
            texts.push(event.results[i][0].transcript);
          }
          setTranscript(texts.join(" ").trim());
        };
        rec.onerror = () => {
          setIsRecording(false);
          setErrorMsg(
            "Không thu được giọng nói (có thể micro đang bận hoặc trong cuộc gọi). Bạn gõ trực tiếp vào ô bên dưới nhé."
          );
        };
        rec.onend = () => setIsRecording(false);
        recognitionRef.current = rec;
        rec.start();
        setIsRecording(true);
        return;
      } catch {
        // rơi xuống MediaRecorder
      }
    }

    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        chunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (evt) => {
          if (evt.data.size > 0) chunksRef.current.push(evt.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          setRecordedBlob(blob);
          stream.getTracks().forEach((t) => t.stop());
          setIsRecording(false);
        };
        recorderRef.current = recorder;
        recorder.start();
        setIsRecording(true);
      } catch {
        setErrorMsg(
          "Trình duyệt chưa được cấp quyền Micro. Bạn hãy gõ câu mô tả hoặc chuyển sang tab 'Gõ 3 con số' nhé."
        );
      }
    } else {
      setErrorMsg(
        "Thiết bị chưa hỗ trợ ghi âm trên trình duyệt này. Bạn gõ 3 con số để tính ngay nhé."
      );
    }
  };

  const stopVoiceCapture = () => {
    recognitionRef.current?.stop();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    let textToSend = transcript.trim();
    if (mode === "manual") {
      if (!netReceived || !totalRepay || !days) {
        setErrorMsg("Vui lòng điền đủ cả 3 con số: thực nhận, tổng phải trả và số ngày vay.");
        return;
      }
      if (totalRepay < netReceived) {
        setErrorMsg("Tổng số tiền phải trả cần lớn hơn hoặc bằng số tiền thực nhận.");
        return;
      }
      textToSend = `Vay thực nhận ${Math.round(netReceived)} đồng, tổng trả ${Math.round(totalRepay)} đồng trong ${Math.round(days)} ngày`;
    } else if (!textToSend && !recordedBlob) {
      setErrorMsg("Hãy bấm nút Micro để nói, hoặc gõ mô tả khoản vay vào ô bên trên.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitVoiceTerms({
        transcriptText: textToSend || null,
        audioBlob: mode === "voice" ? recordedBlob : null,
        auth,
      });
      setSlangPreview(res.slang_tokens ?? []);
      onResultReady(res);
      onOpenChange(false);
      toast.success("Đã tính xong lãi suất thực tế từ lời mô tả của bạn!");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Chưa xử lý được thông tin. Hãy kiểm tra lại nhé."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-xl bg-white text-slate-950">
        <DrawerHeader className="px-6 pt-5 text-left">
          <DrawerTitle className="text-xl font-bold text-slate-950">
            Nói hoặc gõ 3 con số khoản vay
          </DrawerTitle>
          <DrawerDescription className="text-base text-slate-700">
            Dùng khi ứng dụng vay chặn chụp ảnh màn hình. Trợ lý hiểu cả tiếng nói đời thường như &ldquo;củ&rdquo;, &ldquo;chai&rdquo;, &ldquo;xị&rdquo;.
          </DrawerDescription>
        </DrawerHeader>

        <form onSubmit={handleSubmit} className="px-6 py-3 space-y-4 overflow-y-auto max-h-[68dvh]">
          <Tabs
            value={mode}
            onValueChange={(v) => {
              setMode(v as "voice" | "manual");
              setErrorMsg(null);
            }}
          >
            <TabsList className="grid h-12 w-full grid-cols-2 bg-slate-100 p-1">
              <TabsTrigger value="voice" className="text-sm font-bold">
                <Mic className="mr-1.5 size-4" aria-hidden="true" />
                Nói / Gõ tự nhiên
              </TabsTrigger>
              <TabsTrigger value="manual" className="text-sm font-bold">
                <Calculator className="mr-1.5 size-4" aria-hidden="true" />
                Gõ 3 ô số rõ ràng
              </TabsTrigger>
            </TabsList>

            <TabsContent value="voice" className="mt-4 space-y-4">
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                <Button
                  type="button"
                  onClick={isRecording ? stopVoiceCapture : () => void startVoiceCapture()}
                  className={
                    isRecording
                      ? "h-16 w-full rounded-xl bg-red-700 text-lg font-bold text-white hover:bg-red-800"
                      : "h-16 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800"
                  }
                >
                  {isRecording ? (
                    <>
                      <MicOff className="mr-2 size-6" aria-hidden="true" />
                      Đang nghe... Bấm để dừng
                    </>
                  ) : (
                    <>
                      <Mic className="mr-2 size-6" aria-hidden="true" />
                      Bấm nói 3 con số khoản vay
                    </>
                  )}
                </Button>
                {recordedBlob && !isRecording && (
                  <Badge className="bg-emerald-100 text-emerald-900 hover:bg-emerald-100">
                    <CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />
                    Đã ghi âm xong ({Math.max(1, Math.round(recordedBlob.size / 1024))} KB)
                  </Badge>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="voice-transcript-input" className="text-sm font-bold text-slate-900">
                  Nội dung bạn nói (có thể gõ hoặc sửa lại)
                </Label>
                <textarea
                  id="voice-transcript-input"
                  rows={3}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder='Ví dụ: "Mượn 10 củ thực nhận 8 củ rưỡi góp 30 ngày trả 12 củ"'
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-950 focus:border-emerald-700 focus:outline-2 focus:outline-emerald-700/30"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setTranscript(SAMPLE_VOICE_PHRASE)}
                  className="h-9 px-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  <Sparkles className="mr-1 size-3.5" aria-hidden="true" />
                  Điền nhanh câu ví dụ: &ldquo;{SAMPLE_VOICE_PHRASE}&rdquo;
                </Button>
              </div>

              {slangPreview.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {slangPreview.map((token) => (
                    <Badge key={token.raw} variant="outline" className="text-xs">
                      &ldquo;{token.raw}&rdquo; → {formatVnd(token.value_vnd)}
                    </Badge>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="manual" className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="manual-net-input" className="text-sm font-bold text-slate-900">
                  1. Tiền thực nhận về tài khoản của bạn (VND)
                </Label>
                <NumericFormat
                  id="manual-net-input"
                  customInput={Input}
                  value={netReceived ?? ""}
                  thousandSeparator="."
                  decimalSeparator=","
                  allowNegative={false}
                  decimalScale={0}
                  inputMode="numeric"
                  placeholder="Ví dụ: 8.500.000"
                  className="h-12 text-base font-semibold tabular-nums"
                  onValueChange={(v) => setNetReceived(v.floatValue)}
                />
                <p className="text-xs text-slate-600 min-h-4">
                  {netReceived ? vndToVietnameseWords(netReceived) : "Số tiền thực sự cộng vào tài khoản"}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-repay-input" className="text-sm font-bold text-slate-900">
                  2. Tổng số tiền bạn phải trả lại (VND)
                </Label>
                <NumericFormat
                  id="manual-repay-input"
                  customInput={Input}
                  value={totalRepay ?? ""}
                  thousandSeparator="."
                  decimalSeparator=","
                  allowNegative={false}
                  decimalScale={0}
                  inputMode="numeric"
                  placeholder="Ví dụ: 12.000.000"
                  className="h-12 text-base font-semibold tabular-nums"
                  onValueChange={(v) => setTotalRepay(v.floatValue)}
                />
                <p className="text-xs text-slate-600 min-h-4">
                  {totalRepay ? vndToVietnameseWords(totalRepay) : "Cộng hết các kỳ trả + phí dịch vụ"}
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-days-input" className="text-sm font-bold text-slate-900">
                  3. Thời gian vay (bao nhiêu ngày?)
                </Label>
                <NumericFormat
                  id="manual-days-input"
                  customInput={Input}
                  value={days ?? ""}
                  allowNegative={false}
                  decimalScale={0}
                  inputMode="numeric"
                  placeholder="Ví dụ: 30"
                  className="h-12 text-base font-semibold tabular-nums"
                  onValueChange={(v) => setDays(v.floatValue)}
                />
                <p className="text-xs text-slate-600 min-h-4">
                  {formatDaysToVietnamese(days)}
                </p>
              </div>
            </TabsContent>
          </Tabs>

          {errorMsg && (
            <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">
              {errorMsg}
            </p>
          )}

          <DrawerFooter className="px-0 pt-2 pb-4">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-14 w-full rounded-xl bg-slate-950 text-lg font-bold text-white hover:bg-slate-800"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                  Đang tính lãi suất thật...
                </>
              ) : (
                "Kiểm tra lãi suất thật ngay"
              )}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}

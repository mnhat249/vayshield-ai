"use client";

import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { SimoDossier } from "@/lib/sse-types";
import { useOpsStore } from "@/stores/useOpsStore";

interface SimoCopilotSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dossier: SimoDossier | null;
  isLoading: boolean;
  isUnsealing: boolean;
  errorMessage: string | null;
  onRequestUnseal: (nodeId: string) => Promise<void>;
}

/**
 * Ngăn kéo AI Fraud Copilot & Hồ sơ SIMO (File 5 v4.0 Prompt 4 & R12):
 * - Xem hồ sơ SIMO tự tổng hợp từ GET /api/v1/ops/simo-dossier
 * - Mở niêm phong STK có ghi chuỗi băm kiểm toán (unseal=true → audit_chain_entry_hash)
 * - 1 chạm sao chép hồ sơ SIMO & duyệt bản tin cảnh báo khách hàng
 */
export function SimoCopilotSheet({
  open,
  onOpenChange,
  dossier,
  isLoading,
  isUnsealing,
  errorMessage,
  onRequestUnseal,
}: SimoCopilotSheetProps) {
  const approvedAdvisories = useOpsStore((s) => s.approvedAdvisories);
  const approveAdvisory = useOpsStore((s) => s.approveAdvisory);

  const isApproved = dossier ? Boolean(approvedAdvisories[dossier.dossier_id]) : false;

  const copySimoJson = async () => {
    if (!dossier) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(dossier, null, 2));
      toast.success("Đã sao chép Hồ sơ SIMO (JSON) vào bộ nhớ tạm!");
    } catch {
      toast.info("Trình duyệt chặn tự sao chép; hãy chọn nội dung thủ công.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg bg-slate-950 text-slate-100 border-l border-slate-800 overflow-y-auto"
      >
        <SheetHeader className="text-left pb-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">
              <Sparkles className="mr-1 size-3.5" aria-hidden="true" />
              AI Fraud Copilot · Pre-SIMO
            </Badge>
          </div>
          <SheetTitle className="text-xl font-bold text-white">
            Hồ sơ Tài khoản Mồi &amp; Bản tin Cảnh báo
          </SheetTitle>
          <SheetDescription className="text-sm text-slate-400">
            Tổng hợp tự động từ VietQR / OCR / Voice đã che PII, sẵn sàng xuất báo cáo SIMO NHNN.
          </SheetDescription>
        </SheetHeader>

        <div className="px-4 pb-6 space-y-4">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full bg-slate-800" />
              <Skeleton className="h-32 w-full bg-slate-800" />
              <Skeleton className="h-28 w-full bg-slate-800" />
            </div>
          ) : errorMessage ? (
            <Alert className="border-red-800 bg-red-950/60 text-red-100">
              <ShieldAlert className="size-5 text-red-400" aria-hidden="true" />
              <AlertTitle className="font-bold">Chưa tải được hồ sơ SIMO</AlertTitle>
              <AlertDescription className="text-sm text-red-200">{errorMessage}</AlertDescription>
            </Alert>
          ) : dossier ? (
            <>
              {/* Thông tin cốt lõi tài khoản mồi */}
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-lg font-extrabold text-sky-300">
                    {dossier.masked_account_display}
                  </span>
                  <Badge className="bg-red-700 text-white hover:bg-red-700">
                    {dossier.simo_dossier_status}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                  <div>
                    <span className="text-slate-400">Ngân hàng (BIN):</span>{" "}
                    <strong className="font-mono text-white">{dossier.bank_bin}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Quorum thiết bị:</span>{" "}
                    <strong className="font-mono text-emerald-400">
                      {dossier.distinct_device_quorum} máy độc lập
                    </strong>
                  </div>
                </div>
                {dossier.cluster_label && (
                  <p className="text-xs text-slate-300">
                    <span className="text-slate-400">Thuộc cụm:</span>{" "}
                    <strong>{dossier.cluster_label}</strong>
                  </p>
                )}

                <Separator className="bg-slate-800" />

                {/* Niêm phong AES-256-GCM + Audit Hash-Chain */}
                {dossier.unsealed_account_number ? (
                  <div className="rounded-lg border border-amber-700 bg-amber-950/60 p-3 space-y-1">
                    <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <KeyRound className="size-3.5" aria-hidden="true" />
                      Số tài khoản đã mở niêm phong (đã ghi nhật ký kiểm toán):
                    </p>
                    <p className="font-mono text-base font-extrabold text-white">
                      {dossier.unsealed_account_number}
                    </p>
                    {dossier.audit_chain_entry_hash && (
                      <p className="font-mono text-[11px] text-amber-200 break-all">
                        Hash-Chain: {dossier.audit_chain_entry_hash}
                      </p>
                    )}
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isUnsealing}
                    onClick={() => void onRequestUnseal(dossier.mule_node_id)}
                    className="h-10 w-full border-amber-700 bg-slate-950 text-amber-300 hover:bg-amber-950 hover:text-amber-200"
                  >
                    {isUnsealing ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
                        Đang ghi Hash-Chain &amp; mở niêm phong...
                      </>
                    ) : (
                      <>
                        <Lock className="mr-2 size-4" aria-hidden="true" />
                        Mở niêm phong STK (ghi chuỗi băm kiểm toán)
                      </>
                    )}
                  </Button>
                )}
              </div>

              {/* Bằng chứng gom cụm */}
              <div className="space-y-2">
                <p className="text-sm font-bold text-slate-200 flex items-center gap-1.5">
                  <FileText className="size-4 text-sky-400" aria-hidden="true" />
                  Bằng chứng đã che PII ({dossier.evidence.length})
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {dossier.evidence.map((ev, idx) => (
                    <div
                      key={`${ev.reported_at}-${idx}`}
                      className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="border-slate-700 text-sky-300 text-[10px]">
                          {ev.channel}
                        </Badge>
                        <span className="font-mono text-slate-400">
                          {new Date(ev.reported_at).toLocaleString("vi-VN")}
                        </span>
                      </div>
                      <p className="text-slate-200">{ev.masked_snippet_vi}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bản nháp cảnh báo khách hàng từ AI Copilot */}
              {dossier.advisory_draft_vi && (
                <div className="rounded-xl border border-emerald-800 bg-emerald-950/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-emerald-300">
                      Bản tin cảnh báo khách hàng (AI Copilot soạn sẵn)
                    </p>
                    {isApproved && (
                      <Badge className="bg-emerald-600 text-white">
                        <CheckCircle2 className="mr-1 size-3" aria-hidden="true" />
                        Đã duyệt
                      </Badge>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                    {dossier.advisory_draft_vi}
                  </p>
                  <Button
                    type="button"
                    disabled={isApproved}
                    onClick={() => {
                      approveAdvisory(dossier.dossier_id, dossier.advisory_draft_vi!);
                      toast.success("Đã duyệt mẫu bản tin cảnh báo khách hàng!");
                    }}
                    className="h-11 w-full bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
                  >
                    {isApproved
                      ? "Đã duyệt phát hành mẫu cảnh báo"
                      : "Duyệt mẫu cảnh báo khách hàng"}
                  </Button>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => void copySimoJson()}
                className="h-11 w-full border-slate-700 bg-slate-900 text-sm font-bold text-white hover:bg-slate-800"
              >
                <Copy className="mr-2 size-4" aria-hidden="true" />
                Sao chép toàn bộ Hồ sơ SIMO (JSON)
              </Button>
            </>
          ) : (
            <p className="text-sm text-slate-400">
              Bấm vào một nút tài khoản mồi trên đồ thị hoặc bảng để mở hồ sơ SIMO.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

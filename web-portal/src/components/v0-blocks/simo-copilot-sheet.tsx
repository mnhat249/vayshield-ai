"use client";

import { toast } from "sonner";
import {
  CheckCircle,
  Copy,
  Key,
  Lock,
  ShieldWarning,
  SpinnerGap,
} from "@phosphor-icons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
 * Ngăn kéo Fraud Copilot & Hồ sơ SIMO (File 5 v4.0 Prompt 4 & R12), nằm trong phạm vi `.ops-dark`:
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
        className="ops-dark w-full overflow-y-auto border-l bg-background text-foreground sm:max-w-lg"
      >
        <SheetHeader className="pb-2 text-left">
          <p className="text-xs font-medium text-muted-foreground">AI Fraud Copilot · Pre-SIMO</p>
          <SheetTitle className="type-heading">Hồ sơ Tài khoản Mồi &amp; Bản tin Cảnh báo</SheetTitle>
          <SheetDescription>
            Tổng hợp tự động từ VietQR / OCR / Voice đã che PII, sẵn sàng xuất báo cáo SIMO NHNN.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-6">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : errorMessage ? (
            <Alert variant="danger">
              <ShieldWarning size={20} aria-hidden="true" />
              <AlertTitle>Chưa tải được hồ sơ SIMO</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : dossier ? (
            <>
              {/* Thông tin cốt lõi tài khoản mồi */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-base font-semibold">
                    {dossier.masked_account_display}
                  </span>
                  <Badge variant="danger">{dossier.simo_dossier_status}</Badge>
                </div>
                <dl className="divide-y border-y text-sm">
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">Ngân hàng (BIN)</dt>
                    <dd className="font-mono text-xs">{dossier.bank_bin}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">Quorum thiết bị</dt>
                    <dd className="font-medium tabular-nums text-danger">
                      {dossier.distinct_device_quorum} máy độc lập
                    </dd>
                  </div>
                  {dossier.cluster_label && (
                    <div className="flex items-center justify-between gap-3 py-2">
                      <dt className="text-muted-foreground">Thuộc cụm</dt>
                      <dd className="text-right">{dossier.cluster_label}</dd>
                    </div>
                  )}
                </dl>

                {/* Niêm phong AES-256-GCM + Audit Hash-Chain */}
                {dossier.unsealed_account_number ? (
                  <Alert variant="caution">
                    <Key size={16} aria-hidden="true" />
                    <AlertTitle>
                      Số tài khoản đã mở niêm phong (đã ghi nhật ký kiểm toán)
                    </AlertTitle>
                    <AlertDescription className="space-y-1">
                      <p className="font-mono text-sm text-foreground">
                        {dossier.unsealed_account_number}
                      </p>
                      {dossier.audit_chain_entry_hash && (
                        <p className="break-all font-mono text-xs">
                          Hash-Chain: {dossier.audit_chain_entry_hash}
                        </p>
                      )}
                    </AlertDescription>
                  </Alert>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isUnsealing}
                    onClick={() => void onRequestUnseal(dossier.mule_node_id)}
                    className="w-full"
                  >
                    {isUnsealing ? (
                      <>
                        <SpinnerGap size={16} className="animate-spin" aria-hidden="true" />
                        Đang ghi Hash-Chain &amp; mở niêm phong...
                      </>
                    ) : (
                      <>
                        <Lock size={16} aria-hidden="true" />
                        Mở niêm phong STK (ghi chuỗi băm kiểm toán)
                      </>
                    )}
                  </Button>
                )}
              </section>

              {/* Bằng chứng gom cụm */}
              <section className="space-y-2">
                <h3 className="text-sm font-medium">
                  Bằng chứng đã che PII ({dossier.evidence.length})
                </h3>
                <ul className="max-h-48 divide-y overflow-y-auto border-y text-sm">
                  {dossier.evidence.map((ev, idx) => (
                    <li key={`${ev.reported_at}-${idx}`} className="space-y-1 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="font-mono">
                          {ev.channel}
                        </Badge>
                        <span className="font-mono text-xs text-muted-foreground">
                          {new Date(ev.reported_at).toLocaleString("vi-VN")}
                        </span>
                      </div>
                      <p>{ev.masked_snippet_vi}</p>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Bản nháp cảnh báo khách hàng từ AI Copilot */}
              {dossier.advisory_draft_vi && (
                <section className="space-y-3 border-l-4 border-l-safe pl-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium">
                      Bản tin cảnh báo khách hàng (AI Copilot soạn sẵn)
                    </h3>
                    {isApproved && (
                      <Badge variant="safe">
                        <CheckCircle size={12} aria-hidden="true" />
                        Đã duyệt
                      </Badge>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{dossier.advisory_draft_vi}</p>
                  <Button
                    type="button"
                    disabled={isApproved}
                    onClick={() => {
                      approveAdvisory(dossier.dossier_id, dossier.advisory_draft_vi!);
                      toast.success("Đã duyệt mẫu bản tin cảnh báo khách hàng!");
                    }}
                    className="w-full"
                  >
                    {isApproved
                      ? "Đã duyệt phát hành mẫu cảnh báo"
                      : "Duyệt mẫu cảnh báo khách hàng"}
                  </Button>
                </section>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => void copySimoJson()}
                className="w-full"
              >
                <Copy size={16} aria-hidden="true" />
                Sao chép toàn bộ Hồ sơ SIMO (JSON)
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Bấm vào một nút tài khoản mồi trên đồ thị hoặc bảng để mở hồ sơ SIMO.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

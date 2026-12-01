"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { toast } from "sonner";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Users,
  UserX,
} from "lucide-react";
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
import { Separator } from "@/components/ui/separator";
import {
  armShield24h,
  initFamilyPairing,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

interface FamilyPairingPanelProps {
  auth: BorrowerAuthOptions;
  wsConnected: boolean;
  onTriggerCalmLockPreview: () => void;
}

/**
 * Tab "Khiên & Gia đình" trên trang chủ `/` (File 5 v4.0 §2.1 & §3.1):
 * - Thẻ 1: Bật Khiên Bảo Vệ 24 Giờ (POST /api/v1/shield/arm)
 * - Thẻ 2: Ghép đôi Người thân 6 ký tự + Mã QR thực (POST /api/v1/family/pair-init)
 *   kèm biểu ngữ cố định ai đang liên kết + nút Hủy liên kết 1 chạm (EC-S01)
 */
export function FamilyPairingPanel({
  auth,
  wsConnected,
  onTriggerCalmLockPreview,
}: FamilyPairingPanelProps) {
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const shieldExpiresAt = useVayShieldStore((s) => s.shieldExpiresAt);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);
  const sandboxMode = useVayShieldStore((s) => s.sandboxMode);
  const consents = useVayShieldStore((s) => s.consents);

  const setShieldArmed = useVayShieldStore((s) => s.setShieldArmed);
  const setLinkedGuardian = useVayShieldStore((s) => s.setLinkedGuardian);
  const setConsents = useVayShieldStore((s) => s.setConsents);

  const [isArming, setIsArming] = useState(false);
  const [guardianAlias, setGuardianAlias] = useState("Con trai");
  const [borrowerLabel, setBorrowerLabel] = useState("Mẹ");
  const [isCreatingCode, setIsCreatingCode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const isShieldActive =
    Boolean(shieldSessionId) &&
    hsmState !== "S0_IDLE" &&
    (!shieldExpiresAt || new Date(shieldExpiresAt).getTime() > Date.now());

  // Tạo ảnh QR thật bằng thư viện chuẩn `qrcode` (0% tự vẽ SVG!)
  useEffect(() => {
    if (!linkedGuardian?.pairingCode) {
      setQrDataUrl(null);
      return;
    }
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const pairUrl = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [linkedGuardian?.pairingCode]);

  const handleArmShield = async () => {
    setIsArming(true);
    try {
      const eventId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? `web-arm-${crypto.randomUUID()}`
          : `web-arm-${Date.now()}`;
      const res = await armShield24h(
        {
          fiber_key: "default",
          trigger_origin: sandboxMode ? "SANDBOX_SIM" : "STATION_3_NOTIF",
          amount_bucket_tier: "TIER_10M_30M",
          disbursement_at: new Date().toISOString(),
          shield_duration_hours: 24,
          client_event_id: eventId,
        },
        auth
      );
      setShieldArmed({
        sessionId: res.session_id,
        expiresAt: res.shield_expires_at,
        hsmState: res.hsm_state,
      });
      toast.success("Đã bật Khiên Bảo Vệ 24 Giờ thành công!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa bật được Khiên 24h, vui lòng thử lại."
      );
    } finally {
      setIsArming(false);
    }
  };

  const handleCreatePairCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianAlias.trim()) {
      toast.error("Vui lòng nhập tên gọi người thân (ví dụ: Con trai).");
      return;
    }
    setIsCreatingCode(true);
    try {
      const res = await initFamilyPairing(
        {
          guardian_alias: guardianAlias.trim(),
          borrower_display_label: borrowerLabel.trim() || "Mẹ",
        },
        auth
      );
      setConsents({ ...consents, family_link: true });
      setLinkedGuardian({
        linkId: res.link_id,
        guardianAlias: guardianAlias.trim(),
        borrowerDisplayLabel: borrowerLabel.trim() || "Mẹ",
        pairingCode: res.pairing_code,
        qrPayload: res.qr_payload,
        expiresAt: res.expires_at,
        confirmed: false,
      });
      toast.success("Đã tạo mã 6 ký tự! Hãy gửi cho người thân trong 10 phút.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa tạo được mã ghép đôi, vui lòng thử lại."
      );
    } finally {
      setIsCreatingCode(false);
    }
  };

  const copyGuardianLink = async () => {
    if (!linkedGuardian) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const link = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Đã sao chép đường link gửi cho người thân!");
    } catch {
      toast.info(`Mã ghép đôi của bạn là: ${linkedGuardian.pairingCode}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* THẺ 1: KHIÊN BẢO VỆ 24 GIỜ */}
      <Card
        className={`border-2 bg-white shadow-sm ${
          isShieldActive ? "border-emerald-400" : "border-slate-200"
        }`}
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge
              className={
                isShieldActive
                  ? "bg-emerald-700 text-white hover:bg-emerald-700 px-3 py-1 text-sm font-bold"
                  : "bg-slate-200 text-slate-800 hover:bg-slate-200 px-3 py-1 text-sm font-bold"
              }
            >
              {isShieldActive ? "KHIÊN 24 GIỜ: ĐANG BẬT" : "KHIÊN 24 GIỜ: CHƯA BẬT"}
            </Badge>
            {wsConnected && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <span className="size-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                Kết nối giải cứu trực tuyến
              </span>
            )}
          </div>
          <CardTitle className="mt-2 text-2xl font-bold text-slate-950">
            Khiên bảo vệ 24 giờ sau khi nhận tiền vay
          </CardTitle>
          <CardDescription className="text-base text-slate-700">
            Giai đoạn kẻ xấu hay gọi điện giả danh nhân viên ngân hàng hoặc Công an để dụ bạn chuyển ngược tiền vừa giải ngân.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {isShieldActive ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2">
              <p className="flex items-center gap-2 text-base font-bold text-emerald-950">
                <CheckCircle2 className="size-5 text-emerald-700" aria-hidden="true" />
                Khiên đang trông chừng giúp bạn
              </p>
              {shieldExpiresAt && (
                <p className="text-sm text-emerald-900">
                  Hiệu lực đến:{" "}
                  <strong>
                    {new Date(shieldExpiresAt).toLocaleString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      day: "2-digit",
                      month: "2-digit",
                    })}
                  </strong>
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={onTriggerCalmLockPreview}
                className="mt-2 h-12 w-full rounded-xl border-amber-400 bg-white text-base font-bold text-amber-950 hover:bg-amber-50"
              >
                <ShieldAlert className="mr-2 size-5 text-amber-700" aria-hidden="true" />
                Có người đang gọi giục chuyển tiền? Mở Khóa Bình Tĩnh 15s
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              disabled={isArming}
              onClick={() => void handleArmShield()}
              className="h-14 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800"
            >
              {isArming ? (
                <>
                  <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                  Đang kích hoạt Khiên...
                </>
              ) : (
                <>
                  <ShieldCheck className="mr-2 size-6" aria-hidden="true" />
                  Bật Khiên Bảo Vệ 24h ngay
                </>
              )}
            </Button>
          )}
        </CardContent>
      </Card>

      {/* THẺ 2: NHỜ NGƯỜI THÂN BẢO VỆ (MẶC ĐỊNH TẮT — ZERO-AMOUNT PRIVACY) */}
      <Card className="border-2 border-slate-200 bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl font-bold text-slate-950">
            <Users className="size-6 text-emerald-700" aria-hidden="true" />
            Nhờ 1 người thân tin cậy hỗ trợ khi khẩn cấp
          </CardTitle>
          <CardDescription className="text-base text-slate-700">
            Tính năng này mặc định Tắt — chỉ hoạt động khi cả hai người đồng ý ghép mã 6 ký tự.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <Alert className="border-emerald-200 bg-emerald-50 text-emerald-950">
            <EyeOff className="size-5 text-emerald-800" aria-hidden="true" />
            <AlertTitle className="text-base font-bold">
              Giữ kín tuyệt đối số tiền vay của bạn
            </AlertTitle>
            <AlertDescription className="text-sm text-emerald-900">
              Người thân <strong>KHÔNG thấy</strong> bạn vay bao nhiêu tiền hay vay ở đâu — họ chỉ nhận báo động khẩn khi máy phát hiện bạn có dấu hiệu bị kẻ xấu ép chuyển tiền.
            </AlertDescription>
          </Alert>

          {linkedGuardian ? (
            <div className="space-y-4 rounded-2xl border-2 border-emerald-300 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-base font-bold text-slate-950">
                  Người thân đang liên kết: <span className="text-emerald-800">{linkedGuardian.guardianAlias}</span>
                </p>
                <Badge className="bg-emerald-100 text-emerald-900 hover:bg-emerald-100">
                  Mã có hiệu lực 10 phút
                </Badge>
              </div>

              <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-center">
                <p className="text-sm font-medium text-slate-600">
                  Đưa mã 6 ký tự này cho <strong>{linkedGuardian.guardianAlias}</strong> nhập trên trang Người thân:
                </p>
                <p
                  data-testid="pairing-code-value"
                  className="font-mono text-3xl font-extrabold tracking-[0.28em] text-slate-950 select-all"
                >
                  {linkedGuardian.pairingCode}
                </p>
                {qrDataUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR ghép đôi ${linkedGuardian.pairingCode}`}
                    className="size-44 rounded-lg border border-slate-200"
                  />
                )}
                <div className="flex flex-wrap justify-center gap-2 w-full">
                  <Button
                    type="button"
                    onClick={() => void copyGuardianLink()}
                    className="h-12 flex-1 rounded-xl bg-slate-950 text-base font-bold text-white hover:bg-slate-800"
                  >
                    <Copy className="mr-2 size-4" aria-hidden="true" />
                    Sao chép link gửi Zalo
                  </Button>
                  <Link
                    href={`/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`}
                    target="_blank"
                    className="inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 hover:bg-slate-100"
                  >
                    Mở trang Người thân
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <Separator />

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setLinkedGuardian(null);
                  setConsents({ ...consents, family_link: false });
                  toast.success("Đã hủy liên kết người thân.");
                }}
                className="h-11 w-full rounded-xl border-red-300 bg-white text-sm font-bold text-red-700 hover:bg-red-50"
              >
                <UserX className="mr-2 size-4" aria-hidden="true" />
                Hủy liên kết người thân ngay
              </Button>
            </div>
          ) : (
            <form onSubmit={handleCreatePairCode} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="guardian-alias" className="text-sm font-bold text-slate-900">
                    Bạn gọi người thân này là gì?
                  </Label>
                  <Input
                    id="guardian-alias"
                    value={guardianAlias}
                    onChange={(e) => setGuardianAlias(e.target.value)}
                    placeholder="Ví dụ: Con trai, Chồng, Em gái"
                    maxLength={64}
                    className="h-12 text-base"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="borrower-label" className="text-sm font-bold text-slate-900">
                    Người thân gọi bạn là gì?
                  </Label>
                  <Input
                    id="borrower-label"
                    value={borrowerLabel}
                    onChange={(e) => setBorrowerLabel(e.target.value)}
                    placeholder="Ví dụ: Mẹ, Bố, Cô Lan"
                    maxLength={32}
                    className="h-12 text-base"
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isCreatingCode}
                className="h-14 w-full rounded-xl bg-slate-950 text-base font-bold text-white hover:bg-slate-800"
              >
                {isCreatingCode ? (
                  <>
                    <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                    Đang tạo mã bảo mật...
                  </>
                ) : (
                  <>
                    <Lock className="mr-2 size-5" aria-hidden="true" />
                    Tạo mã 6 ký tự mời người thân bảo vệ
                  </>
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

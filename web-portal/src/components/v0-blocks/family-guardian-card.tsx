"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  BellRing,
  CheckCircle2,
  EyeOff,
  Loader2,
  LogOut,
  PhoneCall,
  RefreshCw,
  Share,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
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
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import {
  confirmFamilyPairing,
  sendGuardianRescueCard,
} from "@/lib/api-client";
import { ONTOLOGY_AXIS_PLAIN_VI } from "@/lib/microcopy";
import type {
  AlertDigestPayload,
  EmergencyAlertPayload,
  RescueCardType,
  WebPushSubscription,
} from "@/lib/sse-types";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

interface FamilyGuardianCardProps {
  initialCode?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

async function trySubscribeWebPush(): Promise<WebPushSubscription | null> {
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  if (
    !vapidPublic ||
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    typeof Notification === "undefined"
  ) {
    return null;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return null;
    const reg = await navigator.serviceWorker.register("/sw.js");
    const existing = await reg.pushManager.getSubscription();
    const sub =
      existing ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublic),
      }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
    return {
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    };
  } catch {
    return null;
  }
}

/**
 * Giao diện PWA Người Thân Bảo Hộ (/guardian — File 5 v4.0 Prompt 3):
 * 3 trạng thái tăng dần rõ ràng, không thanh đáy rườm rà:
 * 1. Ghép đôi 6 ký tự + Cam kết Không thấy số tiền + Hướng dẫn iOS PWA (EC-UX05)
 * 2. Trạng thái An tâm (WebSocket Worker sống bền bỉ — EC-UX14)
 * 3. MÀN HÌNH SOS ĐỎ KHẨN CẤP với 2 nút 64px gửi Thẻ Giải cứu 2 chiều
 */
export function FamilyGuardianCard({ initialCode = "" }: FamilyGuardianCardProps) {
  const guardianSession = useVayShieldStore((s) => s.guardianSession);
  const setGuardianSession = useVayShieldStore((s) => s.setGuardianSession);

  const [pairingCode, setPairingCode] = useState(
    initialCode.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6)
  );
  const [consentAccepted, setConsentAccepted] = useState(true);
  const [fallbackEmail, setFallbackEmail] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);

  const [showIosGuide, setShowIosGuide] = useState(false);
  const [isIosNotStandalone, setIsIosNotStandalone] = useState(false);

  const [activeAlert, setActiveAlert] = useState<EmergencyAlertPayload | null>(null);
  const [staleDigest, setStaleDigest] = useState<AlertDigestPayload | null>(null);
  const [isSendingRescue, setIsSendingRescue] = useState(false);
  const [rescueDeliveredAt, setRescueDeliveredAt] = useState<string | null>(null);

  const { speak } = useVietnameseVoice();

  // Phát hiện iPhone Safari chưa thêm PWA vào Màn hình chính (EC-UX05)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const standalone =
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(display-mode: standalone)").matches);
    if (isIos && !standalone) {
      setIsIosNotStandalone(true);
    }
  }, []);

  // Kết nối WebSocket Worker khi đã ghép đôi thành công
  const { status: wsStatus, reconnectNow } = useGuardianWebSocket({
    role: "GUARDIAN",
    enabled: Boolean(guardianSession?.token),
    guardianToken: guardianSession?.token ?? null,
    onEmergencyAlert: (alert) => {
      setActiveAlert(alert);
      setRescueDeliveredAt(null);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate([300, 150, 300, 150, 500]);
      }
      void speak(`${alert.headline_vi}. ${alert.body_vi}`, { force: true });
    },
    onAlertDigest: (digest) => {
      setStaleDigest(digest);
    },
    onServerError: (err) => {
      if (err.code === "LINK_REVOKED") {
        toast.warning("Người vay đã hủy liên kết bảo vệ.");
        setGuardianSession(null);
      }
    },
  });

  const handleConfirmPair = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairError(null);
    const cleanCode = pairingCode.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "");
    if (cleanCode.length !== 6) {
      setPairError("Mã ghép đôi gồm đúng 6 ký tự (chữ in hoa & số, không có I, O, 0, 1).");
      return;
    }
    if (!consentAccepted) {
      setPairError("Vui lòng bật đồng ý tham gia bảo vệ khẩn cấp hai chiều.");
      return;
    }

    setIsConfirming(true);
    try {
      const pushSub = await trySubscribeWebPush();
      const trimmedEmail = fallbackEmail.trim();
      const fallbackContact = trimmedEmail
        ? {
            channel: (trimmedEmail.includes("@") ? "EMAIL" : "SMS") as "EMAIL" | "SMS",
            value: trimmedEmail,
          }
        : null;

      const res = await confirmFamilyPairing({
        pairing_code: cleanCode,
        consent_accepted: true,
        webpush_subscription: pushSub,
        fallback_contact: fallbackContact,
      });

      setGuardianSession({
        linkId: res.link_id,
        guardianAlias: res.guardian_alias,
        borrowerDisplayLabel: res.borrower_display_label ?? null,
        token: res.guardian_session_token,
        expiresAt: res.guardian_session_expires_at,
      });
      toast.success("Ghép đôi bảo vệ thành công!");
    } catch (err) {
      setPairError(
        err instanceof Error ? err.message : "Mã chưa đúng hoặc đã hết hạn 10 phút."
      );
    } finally {
      setIsConfirming(false);
    }
  };

  const handleSendRescue = async (cardType: RescueCardType, customMessage: string) => {
    if (!guardianSession) return;
    setIsSendingRescue(true);
    try {
      const res = await sendGuardianRescueCard(guardianSession.token, {
        escalation_id: activeAlert?.escalation_id ?? null,
        card_type: cardType,
        message_vi: customMessage,
      });
      setRescueDeliveredAt(res.sent_at);
      toast.success("Đã bắn Thẻ Dừng Giao Dịch lên thẳng màn hình người thân!");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa gửi được thẻ, hãy gọi điện trực tiếp ngay!"
      );
    } finally {
      setIsSendingRescue(false);
    }
  };

  const borrowerName = guardianSession?.borrowerDisplayLabel || "Người thân";

  return (
    <div className="space-y-5">
      {/* TRẠNG THÁI 1: CHƯA GHÉP ĐÔI */}
      {!guardianSession && (
        <Card className="border-2 border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <Badge className="w-fit bg-emerald-100 text-emerald-900 hover:bg-emerald-100 px-3 py-1 text-sm font-bold">
              Ứng dụng Người Thân Bảo Hộ
            </Badge>
            <CardTitle className="mt-2 text-2xl font-bold text-slate-950">
              Nhập mã 6 ký tự từ máy người thân
            </CardTitle>
            <CardDescription className="text-base text-slate-700">
              Mất 10 giây để nhận báo động khẩn cấp nếu bố/mẹ có dấu hiệu bị kẻ xấu gọi điện dụ chuyển tiền.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-950">
              <EyeOff className="size-5 text-emerald-800" aria-hidden="true" />
              <AlertTitle className="text-base font-bold">
                Cam kết tôn trọng riêng tư tuyệt đối
              </AlertTitle>
              <AlertDescription className="text-sm text-emerald-900">
                Bạn <strong>KHÔNG thấy</strong> số tiền vay hay lịch sử vay của người thân — chỉ nhận tín hiệu SOS khi có nguy cơ lừa đảo.
              </AlertDescription>
            </Alert>

            {isIosNotStandalone && (
              <Alert className="border-amber-300 bg-amber-50 text-amber-950">
                <Smartphone className="size-5 text-amber-700" aria-hidden="true" />
                <AlertTitle className="text-base font-bold">
                  Bạn đang dùng iPhone — thêm ra Màn hình chính để nhận chuông báo tốt nhất
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-2 text-sm">
                  <p>iOS yêu cầu thêm trang này ra Màn hình chính để bật thông báo đẩy khẩn cấp.</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowIosGuide(true)}
                    className="h-9 bg-white font-bold text-amber-950"
                  >
                    Xem hướng dẫn 2 chạm
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleConfirmPair} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="guardian-pair-code" className="text-base font-bold text-slate-950">
                  Mã ghép đôi 6 ký tự
                </Label>
                <Input
                  id="guardian-pair-code"
                  value={pairingCode}
                  onChange={(e) =>
                    setPairingCode(
                      e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "").slice(0, 6)
                    )
                  }
                  placeholder="VD: K7M9P2"
                  maxLength={6}
                  autoCapitalize="characters"
                  autoComplete="one-time-code"
                  className="h-16 text-center font-mono text-2xl font-extrabold tracking-[0.3em] uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="guardian-fallback" className="text-sm font-bold text-slate-900">
                  Email hoặc SĐT dự phòng khi máy tắt mạng (không bắt buộc)
                </Label>
                <Input
                  id="guardian-fallback"
                  value={fallbackEmail}
                  onChange={(e) => setFallbackEmail(e.target.value)}
                  placeholder="Ví dụ: con.trai@gmail.com hoặc +849..."
                  className="h-12 text-base"
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
                <Label htmlFor="guardian-consent" className="text-sm font-semibold text-slate-900 cursor-pointer">
                  Tôi đồng ý nhận báo động khẩn và chỉ hỗ trợ bảo vệ an toàn tài chính
                </Label>
                <Switch
                  id="guardian-consent"
                  checked={consentAccepted}
                  onCheckedChange={setConsentAccepted}
                />
              </div>

              {pairError && (
                <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-800">
                  {pairError}
                </p>
              )}

              <Button
                type="submit"
                disabled={isConfirming}
                className="h-14 w-full rounded-xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800"
              >
                {isConfirming ? (
                  <>
                    <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                    Đang kết nối bảo vệ...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="mr-2 size-6" aria-hidden="true" />
                    Xác nhận bảo vệ ngay
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* TRẠNG THÁI 3: MÀN HÌNH SOS ĐỎ KHẨN CẤP */}
      {guardianSession && activeAlert && (
        <Card className="border-4 border-red-600 bg-white shadow-lg">
          <CardHeader className="bg-red-700 text-white">
            <div className="flex items-center justify-between gap-2">
              <Badge className="bg-white text-red-800 hover:bg-white px-3 py-1 text-sm font-extrabold">
                <BellRing className="mr-1.5 size-4" aria-hidden="true" />
                CẢNH BÁO KHẨN CẤP SOS
              </Badge>
              <span className="text-xs font-semibold text-red-100">
                {new Date(activeAlert.raised_at).toLocaleTimeString("vi-VN")}
              </span>
            </div>
            <CardTitle className="mt-2 text-2xl font-extrabold leading-snug">
              {activeAlert.headline_vi}
            </CardTitle>
            <CardDescription className="text-base text-red-50">
              {activeAlert.body_vi}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {activeAlert.detected_axes.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2">
                <p className="text-sm font-bold text-red-950">
                  Dấu hiệu nguy hiểm ghi nhận trên thiết bị của {borrowerName}:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-sm font-semibold text-red-900">
                  {activeAlert.detected_axes.map((axis) => (
                    <li key={axis}>{ONTOLOGY_AXIS_PLAIN_VI[axis]}</li>
                  ))}
                </ul>
              </div>
            )}

            {rescueDeliveredAt ? (
              <Alert className="border-2 border-emerald-500 bg-emerald-50 text-emerald-950">
                <CheckCircle2 className="size-6 text-emerald-700" aria-hidden="true" />
                <AlertTitle className="text-lg font-extrabold">
                  Thẻ dừng giao dịch đã hiện trên màn hình máy {borrowerName}!
                </AlertTitle>
                <AlertDescription className="text-sm text-emerald-900">
                  Hệ thống cũng tự động đọc to lời nhắc bằng giọng nói trên máy {borrowerName}. Bạn hãy gọi điện xác nhận thêm nhé.
                </AlertDescription>
              </Alert>
            ) : (
              <Button
                type="button"
                disabled={isSendingRescue}
                onClick={() =>
                  void handleSendRescue(
                    "STOP_TRANSFER_NOW",
                    `${borrowerName} ơi dừng chuyển tiền ngay! Đừng nghe người lạ trên điện thoại, gọi lại cho ${guardianSession.guardianAlias} liền nhé!`
                  )
                }
                className="h-16 w-full rounded-xl bg-red-700 text-lg font-extrabold text-white shadow-md hover:bg-red-800"
              >
                {isSendingRescue ? (
                  <>
                    <Loader2 className="mr-2 size-6 animate-spin" aria-hidden="true" />
                    Đang bắn thẻ chặn...
                  </>
                ) : (
                  <>
                    <ShieldAlert className="mr-2 size-6" aria-hidden="true" />
                    GỬI THẺ DỪNG GIAO DỊCH LÊN MÁY {borrowerName.toUpperCase()} NGAY
                  </>
                )}
              </Button>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSendingRescue}
                onClick={() =>
                  void handleSendRescue(
                    "CALL_ME_NOW",
                    `${borrowerName} ơi tắt máy người lạ rồi gọi lại cho ${guardianSession.guardianAlias} ngay nhé!`
                  )
                }
                className="h-14 rounded-xl border-2 border-slate-900 text-base font-bold text-slate-950"
              >
                <PhoneCall className="mr-2 size-5 text-emerald-700" aria-hidden="true" />
                Nhắc {borrowerName} gọi lại ngay
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setActiveAlert(null)}
                className="h-14 rounded-xl text-sm font-semibold text-slate-700"
              >
                Đã liên hệ an toàn — Đóng báo động
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TRẠNG THÁI 2: AN TÂM (MẶC ĐỊNH SAU KHI GHÉP ĐÔI) */}
      {guardianSession && !activeAlert && (
        <Card className="border-2 border-emerald-300 bg-white shadow-sm">
          <CardHeader className="bg-emerald-50/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge
                className={
                  wsStatus === "connected"
                    ? "bg-emerald-700 text-white hover:bg-emerald-700 px-3 py-1 text-sm font-bold"
                    : "bg-amber-600 text-white hover:bg-amber-600 px-3 py-1 text-sm font-bold"
                }
              >
                {wsStatus === "connected" ? (
                  <>
                    <Wifi className="mr-1.5 size-4" aria-hidden="true" />
                    Đang kết nối trực tuyến
                  </>
                ) : (
                  <>
                    <WifiOff className="mr-1.5 size-4" aria-hidden="true" />
                    Đang kết nối lại...
                  </>
                )}
              </Badge>
              {wsStatus !== "connected" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void reconnectNow()}
                  className="h-9 text-xs font-bold"
                >
                  <RefreshCw className="mr-1 size-3.5" aria-hidden="true" />
                  Kết nối lại
                </Button>
              )}
            </div>

            <CardTitle className="mt-2 text-2xl font-bold text-emerald-950">
              Thiết bị của {borrowerName} đang được bảo vệ
            </CardTitle>
            <CardDescription className="text-base text-emerald-900">
              Vai trò của bạn: <strong>{guardianSession.guardianAlias}</strong>. Hệ thống sẽ đổ chuông &amp; rung ngay lập tức nếu phát hiện nguy cơ lừa đảo.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            {staleDigest && staleDigest.stale_alert_count > 0 && (
              <Alert className="border-amber-300 bg-amber-50 text-amber-950">
                <BellRing className="size-5 text-amber-700" aria-hidden="true" />
                <AlertTitle className="text-base font-bold">
                  Có {staleDigest.stale_alert_count} cảnh báo trước đó khi bạn mất mạng
                </AlertTitle>
                <AlertDescription className="text-sm">{staleDigest.summary_vi}</AlertDescription>
              </Alert>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-1">
              <p className="font-bold text-slate-900">Bảo vệ quyền riêng tư hai chiều:</p>
              <p>
                Màn hình này không hiển thị số tiền hay lịch sử vay của {borrowerName}. Khi cần, bạn vẫn có thể chủ động gửi thẻ nhắc dừng giao dịch xuống máy {borrowerName} bất cứ lúc nào.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={isSendingRescue}
              onClick={() =>
                void handleSendRescue(
                  "STOP_TRANSFER_NOW",
                  `${borrowerName} ơi dừng chuyển tiền lại đã, gọi cho ${guardianSession.guardianAlias} kiểm tra cùng nhé!`
                )
              }
              className="h-14 w-full rounded-xl border-2 border-emerald-700 text-base font-bold text-emerald-900 hover:bg-emerald-50"
            >
              <ShieldCheck className="mr-2 size-5" aria-hidden="true" />
              Gửi Thẻ Nhắc Dừng Giao Dịch tới máy {borrowerName}
            </Button>

            <Separator />

            <div className="flex items-center justify-between">
              <Link href="/" className="text-sm font-semibold text-slate-700 hover:underline">
                ← Quay về trang Người đi vay
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setGuardianSession(null);
                  setActiveAlert(null);
                  toast.info("Đã đăng xuất khỏi phiên Người thân trên máy này.");
                }}
                className="text-sm font-semibold text-red-700 hover:bg-red-50"
              >
                <LogOut className="mr-1.5 size-4" aria-hidden="true" />
                Ngắt kết nối
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* NGĂN KÉO HƯỚNG DẪN CÀI PWA TRÊN IPHONE (EC-UX05) */}
      <Drawer open={showIosGuide} onOpenChange={setShowIosGuide}>
        <DrawerContent className="mx-auto max-w-md bg-white text-slate-950">
          <DrawerHeader className="px-6 pt-5 text-left">
            <DrawerTitle className="text-xl font-bold">
              Thêm VayShield ra Màn hình chính iPhone (2 chạm)
            </DrawerTitle>
            <DrawerDescription className="text-base text-slate-700">
              Giúp iPhone nhận được chuông báo động khẩn ngay cả khi bạn khóa màn hình.
            </DrawerDescription>
          </DrawerHeader>
          <div className="px-6 py-3 space-y-3 text-base">
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
              <Share className="mt-0.5 size-5 shrink-0 text-blue-600" aria-hidden="true" />
              <p>
                <strong>Chạm 1:</strong> Bấm nút <strong>Chia sẻ</strong> (ô vuông có mũi tên đi lên) ở thanh dưới cùng của Safari.
              </p>
            </div>
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 p-3.5">
              <Smartphone className="mt-0.5 size-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <p>
                <strong>Chạm 2:</strong> Cuộn xuống chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong> rồi bấm <strong>Thêm</strong>.
              </p>
            </div>
          </div>
          <DrawerFooter className="px-6 pb-5">
            <Button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="h-12 w-full rounded-xl bg-slate-950 text-base font-bold text-white"
            >
              Đã hiểu
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

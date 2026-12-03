"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowSquareOut, Copy, SpinnerGap, Trash } from "@phosphor-icons/react";
import { toast } from "sonner";
import {
  armShield24h,
  initFamilyPairing,
  type BorrowerAuthOptions,
} from "@/lib/api-client";
import { EscalationTimeline } from "@/components/craft/escalation-timeline";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEscalationStore } from "@/stores/useEscalationStore";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

/** Khiên 24h: bật bảo vệ sau giải ngân và mời người thân (không lộ số tiền vay). */
export function ShieldWorkbench() {
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const shieldExpiresAt = useVayShieldStore((s) => s.shieldExpiresAt);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);

  const setShieldArmed = useVayShieldStore((s) => s.setShieldArmed);
  const setLinkedGuardian = useVayShieldStore((s) => s.setLinkedGuardian);
  const setConsents = useVayShieldStore((s) => s.setConsents);
  const openInterception = useVayShieldStore((s) => s.openInterception);
  const latestEscalation = useEscalationStore((s) =>
    s.latestId ? s.records[s.latestId] : undefined
  );

  const auth: BorrowerAuthOptions = { dailyWageVnd, consents };

  const [isArming, setIsArming] = useState(false);
  const [guardianAlias, setGuardianAlias] = useState("Con trai");
  const [borrowerLabel, setBorrowerLabel] = useState("Mẹ");
  const [isCreatingCode, setIsCreatingCode] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const isShieldActive =
    Boolean(shieldSessionId) &&
    hsmState !== "S0_IDLE" &&
    (!shieldExpiresAt || new Date(shieldExpiresAt).getTime() > Date.now());

  useEffect(() => {
    if (!linkedGuardian?.pairingCode) {
      setQrDataUrl(null);
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const pairUrl = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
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
          trigger_origin: "STATION_3_NOTIF",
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
      toast.success("Đã bật Khiên 24h.");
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
      toast.error("Hãy nhập tên gọi người thân, ví dụ: Con trai, Chị gái.");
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
      toast.success("Đã tạo mã. Hãy gửi cho người thân trong 10 phút.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Chưa tạo được mã ghép đôi, vui lòng thử lại."
      );
    } finally {
      setIsCreatingCode(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!linkedGuardian) return;
    const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const url = `${origin}/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`;
    const message = `Mở link này để nhận cảnh báo khẩn nếu ${linkedGuardian.borrowerDisplayLabel} gặp cuộc gọi lừa đảo (không lộ số tiền vay): ${url} — Mã 6 ký tự: ${linkedGuardian.pairingCode}`;
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Đã sao chép lời mời.");
    } catch {
      toast.info(`Mã ghép đôi của bạn: ${linkedGuardian.pairingCode}`);
    }
  };

  const expiresDisplay = shieldExpiresAt
    ? new Date(shieldExpiresAt).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      })
    : null;

  return (
    <div className="space-y-8 sm:space-y-10">
      <section className="space-y-3">
        <h1 className="type-display text-foreground">Khiên 24h</h1>
        <p className="max-w-prose text-base text-muted-foreground">
          Kẻ lừa đảo thường gọi giả danh ngân hàng ngay sau khi bạn nhận tiền vay để dụ chuyển
          ngược lại. Khiên 24h nhắc bạn bình tĩnh 15 giây và báo người thân kịp thời.
        </p>
      </section>

      <section className="space-y-4 rounded-lg border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isShieldActive ? "safe" : "caution"}>
            {isShieldActive ? "Đang bảo vệ" : "Chưa bật"}
          </Badge>
          <p className="text-sm text-muted-foreground">
            {isShieldActive && expiresDisplay
              ? `Có hiệu lực tới ${expiresDisplay}`
              : "Khiên chưa chạy"}
          </p>
        </div>
        <p className="max-w-prose text-base text-foreground">
          {isShieldActive
            ? "Nếu có cuộc gọi lạ khi bạn mở chuyển tiền, ứng dụng sẽ khóa 15 giây để bạn kịp suy nghĩ."
            : "Khiên không giữ tiền và không hỏi mật khẩu. Nó chỉ nhắc bạn bình tĩnh và gửi tín hiệu cho người thân."}
        </p>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            size="lg"
            disabled={isArming}
            onClick={() => void handleArmShield()}
            className="w-full sm:w-auto"
          >
            {isArming ? (
              <>
                <SpinnerGap size={20} className="animate-spin" aria-hidden="true" />
                Đang bật...
              </>
            ) : isShieldActive ? (
              "Gia hạn thêm 24 giờ"
            ) : (
              "Bật Khiên 24h"
            )}
          </Button>
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() =>
              openInterception({
                sessionId: shieldSessionId ?? "preview-calm-session",
                audioCallState: "ACTIVE_VOIP",
                screenShareDetected: false,
                reasonHeadline:
                  "Phát hiện bạn mở chuyển tiền khi đang nghe cuộc gọi lạ ngay sau khi nhận vay",
              })
            }
          >
            Xem thử khóa 15 giây
          </Button>
        </div>
      </section>

      {latestEscalation && (
        <EscalationTimeline record={latestEscalation} title="Báo động gần nhất tới người thân" />
      )}

      <section id="family" className="space-y-6 rounded-lg border bg-card p-4 sm:p-6">
        <div className="space-y-1">
          <h2 className="type-title text-foreground">Mời người thân để mắt giúp</h2>
          <p className="max-w-prose text-base text-muted-foreground">
            Khi có cuộc gọi đáng ngờ, người thân nhận báo động để gọi ngăn kịp. Họ không thấy bạn
            vay bao nhiêu hay vay ở đâu.
          </p>
        </div>

        <dl className="divide-y text-sm">
          <div className="space-y-1 pb-3">
            <dt className="font-medium text-foreground">Tin nhắn người thân sẽ nhận</dt>
            <dd className="text-muted-foreground">
              &ldquo;[VayShield khẩn] {borrowerLabel || "Người thân của bạn"} đang có dấu hiệu gặp
              cuộc gọi thúc ép chuyển tiền. Hãy gọi hỏi thăm ngay.&rdquo;
            </dd>
          </div>
          <div className="space-y-1 pt-3">
            <dt className="font-medium text-foreground">Số tiền vay</dt>
            <dd className="text-muted-foreground">Được ẩn hoàn toàn.</dd>
          </div>
        </dl>

        {!linkedGuardian ? (
          <form onSubmit={handleCreatePairCode} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="shield-guardian-alias">Bạn muốn mời ai?</Label>
                <Input
                  id="shield-guardian-alias"
                  type="text"
                  value={guardianAlias}
                  onChange={(e) => setGuardianAlias(e.target.value)}
                  maxLength={40}
                  placeholder="Con trai"
                  className="h-11"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="shield-borrower-label">Tên hiện trên máy người thân</Label>
                <Input
                  id="shield-borrower-label"
                  type="text"
                  value={borrowerLabel}
                  onChange={(e) => setBorrowerLabel(e.target.value)}
                  maxLength={40}
                  placeholder="Mẹ"
                  className="h-11"
                />
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={isCreatingCode}
              className="w-full sm:w-auto"
            >
              {isCreatingCode ? (
                <>
                  <SpinnerGap size={20} className="animate-spin" aria-hidden="true" />
                  Đang tạo mã...
                </>
              ) : (
                "Tạo mã mời người thân"
              )}
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="type-heading text-foreground">
                  Mã ghép đôi với {linkedGuardian.guardianAlias}
                </h3>
                <p className="text-sm text-muted-foreground">
                  Có hiệu lực 10 phút. Nhập sai 3 lần sẽ bị khóa.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLinkedGuardian(null);
                  toast.info("Đã hủy mã ghép đôi hiện tại.");
                }}
              >
                <Trash size={16} aria-hidden="true" />
                Hủy liên kết
              </Button>
            </div>

            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              {qrDataUrl && (
                <div className="shrink-0 rounded-md border bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt="Mã QR ghép đôi người thân"
                    className="size-36"
                  />
                </div>
              )}
              <div className="w-full flex-1 space-y-3">
                <p className="text-xs font-medium text-muted-foreground">Mã 6 ký tự</p>
                <p className="rounded-md bg-muted px-4 py-3 text-center font-mono type-title tracking-widest text-foreground">
                  {linkedGuardian.pairingCode}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void handleCopyInviteLink()}>
                    <Copy size={16} aria-hidden="true" />
                    Chép lời mời
                  </Button>
                  <Link
                    href={`/guardian?code=${encodeURIComponent(linkedGuardian.pairingCode)}`}
                    className={buttonVariants({ variant: "outline" })}
                  >
                    <ArrowSquareOut size={16} aria-hidden="true" />
                    Mở thử trang người thân
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

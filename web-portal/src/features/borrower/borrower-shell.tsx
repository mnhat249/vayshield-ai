"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CaretDown,
  FirstAidKit,
  GearSix,
  MagnifyingGlass,
  ShieldCheck,
  X,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { JourneyRail } from "@/components/craft/journey-rail";
import { PrivacySettingsDrawer } from "@/components/v0-blocks/onboarding-sheet";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useJourneyBootstrap } from "@/hooks/useJourneyBootstrap";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import type { BorrowerAuthOptions } from "@/lib/api-client";
import { formatClock, isStaleAlert } from "@/lib/escalation-timeline";
import { useEscalationStore } from "@/stores/useEscalationStore";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";
import { ROLE_LINKS } from "./role-links";

interface BorrowerShellProps {
  children: React.ReactNode;
  hasCompletedAudit?: boolean;
}

/**
 * Khung giao diện của Người vay (B2C).
 * - Desktop: thanh trên + cột chính + cột lộ trình 288px.
 * - Mobile: thanh đáy 3 mục.
 */
export function BorrowerShell({ children, hasCompletedAudit = false }: BorrowerShellProps) {
  const pathname = usePathname();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement | null>(null);

  // Đóng menu "Dành cho tổ chức" khi nhấn Escape hoặc bấm ra ngoài
  useEffect(() => {
    if (!roleMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRoleMenuOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (roleMenuRef.current && !roleMenuRef.current.contains(e.target as Node)) {
        setRoleMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [roleMenuOpen]);

  const bootstrap = useJourneyBootstrap();
  const dailyWageVnd = useVayShieldStore((s) => s.dailyWageVnd);
  const consents = useVayShieldStore((s) => s.consents);
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);
  const incomingRescueCard = useVayShieldStore((s) => s.incomingRescueCard);
  const setIncomingRescueCard = useVayShieldStore((s) => s.setIncomingRescueCard);

  const auth: BorrowerAuthOptions = { dailyWageVnd, consents };
  const { speak } = useVietnameseVoice(auth);

  const receiveEscalationAck = useEscalationStore((s) => s.receiveAck);
  const receiveEscalationFallback = useEscalationStore((s) => s.receiveFallback);

  const isShieldArmed = Boolean(shieldSessionId) && hsmState !== "S0_IDLE";

  // Kênh WebSocket 2 chiều nhận Thẻ Giải cứu từ Người thân
  useGuardianWebSocket({
    role: "BORROWER",
    enabled: Boolean(linkedGuardian) || Boolean(shieldSessionId),
    borrowerAuth: auth,
    onRescueCard: (card, sentAt) => {
      // S2-EC45: thẻ cũ > 45 phút (máy mất mạng lâu, server phát lại khi nối) → không đọc to giữa đêm.
      if (sentAt && isStaleAlert(sentAt, Date.now())) {
        toast.info(
          `Tin nhắn cũ từ ${card.guardian_alias} lúc ${formatClock(sentAt)} (khi máy bạn mất mạng). Hãy gọi lại khi thuận tiện.`,
          { duration: 8_000 }
        );
        return;
      }
      setIncomingRescueCard(card);
      toast.success(`Tin nhắn khẩn từ ${card.guardian_alias}: ${card.message_vi}`, {
        duration: 12_000,
      });
      void speak(card.tts_script_vi || card.message_vi, { force: true });
    },
    onEscalationAck: (ack) => {
      receiveEscalationAck(ack);
      toast.success(ack.message_vi);
    },
    onEscalationFallback: (fb) => {
      receiveEscalationFallback(fb);
      toast.info(fb.message_vi);
    },
  });

  const navItems = [
    { href: "/", label: "Kiểm tra vay", shortLabel: "Kiểm tra", icon: MagnifyingGlass },
    { href: "/shield", label: "Khiên 24h & Gia đình", shortLabel: "Khiên 24h", icon: ShieldCheck },
    { href: "/triage", label: "Cấp cứu 60 phút", shortLabel: "Cấp cứu", icon: FirstAidKit },
  ];

  return (
    <div className="min-h-dvh bg-background pb-24 lg:pb-12">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-stretch justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <ShieldCheck size={18} weight="regular" />
            </span>
            <span className="type-heading text-foreground">VayShield</span>
          </Link>

          <nav aria-label="Điều hướng chính" className="hidden items-stretch gap-6 md:flex">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center text-sm font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
            {isShieldArmed && (
              <span className="flex items-center">
                <Badge variant="safe">Khiên 24h đang bật</Badge>
              </span>
            )}
          </nav>

          <div ref={roleMenuRef} className="relative flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={roleMenuOpen}
              onClick={() => setRoleMenuOpen((v) => !v)}
            >
              <span className="sm:hidden">Tổ chức</span>
              <span className="hidden sm:inline">Dành cho tổ chức</span>
              <CaretDown size={14} weight="regular" />
            </Button>

            {roleMenuOpen && (
              <div className="absolute right-0 top-12 z-40 w-72 rounded-lg border border-border bg-popover p-1 shadow-lg">
                {ROLE_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setRoleMenuOpen(false)}
                    className="block rounded-md px-3 py-2 text-left transition-colors hover:bg-muted"
                  >
                    <p className="text-sm font-medium text-foreground">{link.title}</p>
                    <p className="text-xs text-muted-foreground">{link.desc}</p>
                  </Link>
                ))}
              </div>
            )}

            <Button
              variant="ghost"
              size="icon"
              aria-label="Mở cài đặt quyền riêng tư"
              onClick={() => setSettingsOpen(true)}
            >
              <GearSix size={20} weight="regular" />
            </Button>
          </div>
        </div>
      </header>

      {/* Thẻ giải cứu do người thân gửi tới */}
      {incomingRescueCard && (
        <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6">
          <Alert variant="safe" className="flex items-start justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-xs font-medium text-safe">Tin nhắn khẩn từ gia đình</p>
              <p className="mt-0.5 text-base font-semibold text-foreground">
                {incomingRescueCard.guardian_alias}: &ldquo;{incomingRescueCard.message_vi}&rdquo;
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Ẩn thẻ giải cứu"
              onClick={() => setIncomingRescueCard(null)}
            >
              <X size={16} weight="bold" />
            </Button>
          </Alert>
        </div>
      )}

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_288px] lg:items-start">
          <main id="main-content" className="min-w-0 space-y-8 lg:space-y-10">
            {children}
          </main>

          <div className="hidden lg:block">
            <JourneyRail
              hasCompletedAudit={hasCompletedAudit}
              storageMode={bootstrap.storage_mode}
            />
          </div>
        </div>
      </div>

      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {active && (
                  <span className="absolute inset-x-4 top-0 h-0.5 bg-primary" aria-hidden="true" />
                )}
                <Icon size={20} weight="regular" />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <PrivacySettingsDrawer open={settingsOpen} onOpenChange={setSettingsOpen} />
      <ShieldInterceptionModal auth={auth} onSpeak={speak} />
    </div>
  );
}

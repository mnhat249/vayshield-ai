"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  Buildings,
  FirstAidKit,
  Flask,
  GearSix,
  MagnifyingGlass,
  ShieldCheck,
  X,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { JourneyRail } from "@/components/craft/journey-rail";
import { PrivacySettingsDrawer } from "@/components/v0-blocks/onboarding-sheet";
import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { useGuardianWebSocket } from "@/hooks/useGuardianWebSocket";
import { useJourneyBootstrap } from "@/hooks/useJourneyBootstrap";
import { useVietnameseVoice } from "@/hooks/useVietnameseVoice";
import type { BorrowerAuthOptions } from "@/lib/api-client";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

interface BorrowerShellProps {
  children: React.ReactNode;
  hasCompletedAudit?: boolean;
}

/**
 * Khung giao diện chính của Người vay (B2C) — giấy ấm #F8F6F1, Xanh Rừng #0B4F4A.
 * - KHÔNG có Modal chặn mở đầu, KHÔNG có nút "Dùng thử" gây hiểu lầm.
 * - Desktop: 2 cột dẫn đường (Vùng thao tác + Bản đồ 4 Bước Bảo Vệ).
 * - Mobile: Thanh đáy 3 nút 56px dễ bấm bằng ngón cái.
 */
export function BorrowerShell({ children, hasCompletedAudit = false }: BorrowerShellProps) {
  const pathname = usePathname();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);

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

  const isShieldArmed = Boolean(shieldSessionId) && hsmState !== "S0_IDLE";

  // Kênh WebSocket 2 chiều nhận Thẻ Giải cứu từ Người thân
  useGuardianWebSocket({
    role: "BORROWER",
    enabled: Boolean(linkedGuardian) || Boolean(shieldSessionId),
    borrowerAuth: auth,
    onRescueCard: (card) => {
      setIncomingRescueCard(card);
      toast.success(`Tin nhắn khẩn từ ${card.guardian_alias}: ${card.message_vi}`, {
        duration: 12_000,
      });
      void speak(card.tts_script_vi || card.message_vi, { force: true });
    },
    onEscalationAck: (ack) => toast.success(ack.message_vi),
    onEscalationFallback: (fb) => toast.info(fb.message_vi),
  });

  const navItems = [
    { href: "/", label: "Kiểm tra vay", shortLabel: "Kiểm tra", icon: MagnifyingGlass },
    { href: "/shield", label: "Khiên 24h & Gia đình", shortLabel: "Khiên 24h", icon: ShieldCheck },
    { href: "/triage", label: "Cấp cứu 60 phút", shortLabel: "Cấp cứu", icon: FirstAidKit },
  ];

  return (
    <div className="min-h-dvh bg-background pb-24 lg:pb-12">
      {/* TopBar thanh lịch kiểu Wise / Mercury */}
      <header className="sticky top-0 z-30 border-b border-border bg-[#F8F6F1]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#0B4F4A] text-white shadow-xs">
              <ShieldCheck size={24} weight="duotone" />
            </span>
            <div>
              <p className="text-base font-extrabold tracking-tight text-foreground leading-none">
                VayShield
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    isShieldArmed ? "bg-[#157F5C]" : "bg-[#0B4F4A]/50"
                  )}
                />
                {isShieldArmed ? "Khiên 24h đang bật" : "Trợ lý an toàn vay"}
              </p>
            </div>
          </Link>

          {/* Thanh điều hướng Desktop */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden md:flex items-center gap-1 rounded-2xl border border-border bg-white/80 p-1"
          >
            {navItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors",
                    active
                      ? "text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="borrower-nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#0B4F4A]"
                    />
                  )}
                  <Icon
                    size={18}
                    weight={active ? "fill" : "duotone"}
                    className="relative z-10"
                  />
                  <span className="relative z-10">{item.label}</span>
                  {item.href === "/shield" && isShieldArmed && !active && (
                    <span className="relative z-10 size-2 rounded-full bg-[#157F5C]" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Nút phụ gọn gàng bên phải: Chuyển vai trò (Ngân hàng / Giám khảo) + Cài đặt */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoleMenuOpen((v) => !v)}
              className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-white px-3 text-xs font-bold text-muted-foreground transition-colors hover:border-[#0B4F4A]/40 hover:text-foreground"
            >
              <Buildings size={16} weight="duotone" className="text-[#0B4F4A]" />
              Cổng Ngân hàng
            </button>

            {roleMenuOpen && (
              <div className="absolute right-0 top-12 z-40 w-64 rounded-2xl border border-border bg-card p-2 shadow-xl">
                <p className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Không gian chuyên môn riêng
                </p>
                <Link
                  href="/workspace"
                  onClick={() => setRoleMenuOpen(false)}
                  className="flex items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors hover:bg-secondary"
                >
                  <Buildings size={18} weight="duotone" className="mt-0.5 text-[#0B4F4A]" />
                  <div>
                    <p className="text-sm font-bold text-foreground">Fraud Ops Studio</p>
                    <p className="text-xs text-muted-foreground">
                      Đồ thị Pre-SIMO & SIMO Copilot cho ngân hàng
                    </p>
                  </div>
                </Link>
                <Link
                  href="/demo"
                  onClick={() => setRoleMenuOpen(false)}
                  className="flex items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors hover:bg-secondary"
                >
                  <Flask size={18} weight="duotone" className="mt-0.5 text-[#B45309]" />
                  <div>
                    <p className="text-sm font-bold text-foreground">Cổng Trình Diễn Giám Khảo</p>
                    <p className="text-xs text-muted-foreground">
                      Kịch bản Sandbox 3 bước cô lập an toàn
                    </p>
                  </div>
                </Link>
                <Link
                  href="/guardian"
                  onClick={() => setRoleMenuOpen(false)}
                  className="flex items-start gap-2.5 rounded-xl p-2.5 text-left transition-colors hover:bg-secondary"
                >
                  <ShieldCheck size={18} weight="duotone" className="mt-0.5 text-[#157F5C]" />
                  <div>
                    <p className="text-sm font-bold text-foreground">Cổng Người Thân (/guardian)</p>
                    <p className="text-xs text-muted-foreground">
                      Nhập mã 6 ký tự & bắn Thẻ Giải Cứu 2 chiều
                    </p>
                  </div>
                </Link>
              </div>
            )}

            <button
              type="button"
              aria-label="Mở cài đặt quyền riêng tư"
              onClick={() => setSettingsOpen(true)}
              className="flex size-10 items-center justify-center rounded-xl border border-border bg-white text-foreground transition-colors hover:bg-secondary"
            >
              <GearSix size={20} weight="duotone" />
            </button>
          </div>
        </div>
      </header>

      {/* Biểu ngữ xanh lớn nhất khi Người thân bắn Thẻ Giải Cứu 2 chiều */}
      {incomingRescueCard && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div className="flex items-start justify-between gap-3 rounded-2xl border-2 border-[#157F5C] bg-[#ECF8F3] p-4 shadow-md">
            <div className="flex items-start gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#157F5C] text-white">
                <ShieldCheck size={24} weight="fill" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#157F5C]">
                  Thẻ Giải Cứu Khẩn Từ Gia Đình
                </p>
                <p className="mt-0.5 text-base font-extrabold text-foreground">
                  {incomingRescueCard.guardian_alias}: &ldquo;{incomingRescueCard.message_vi}&rdquo;
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Ẩn thẻ giải cứu"
              onClick={() => setIncomingRescueCard(null)}
              className="rounded-lg p-1.5 text-[#157F5C] hover:bg-[#157F5C]/10"
            >
              <X size={18} weight="bold" />
            </button>
          </div>
        </div>
      )}

      {/* Bố cục 2 cột dẫn đường Desktop + 1 cột gọn Mobile */}
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start">
          <main id="main-content" className="min-w-0 space-y-5">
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

      {/* Thanh điều hướng đáy Mobile (3 nút lớn 56px, Phosphor Duotone) */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-3 py-2 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1.5">
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-bold transition-colors",
                  active
                    ? "bg-[#0B4F4A] text-white shadow-xs"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                )}
              >
                <Icon size={22} weight={active ? "fill" : "duotone"} />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Ngăn kéo Quyền riêng tư & Khóa Bình Tĩnh (chỉ mở khi người dùng chủ động bấm) */}
      <PrivacySettingsDrawer open={settingsOpen} onOpenChange={setSettingsOpen} />
      <ShieldInterceptionModal auth={auth} onSpeak={speak} />
    </div>
  );
}

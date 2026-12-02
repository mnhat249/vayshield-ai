"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckCircle,
  EyeSlash,
  FirstAidKit,
  LockKey,
  MagnifyingGlass,
  ShieldCheck,
  UsersThree,
  Wallet,
} from "@phosphor-icons/react";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

interface JourneyRailProps {
  hasCompletedAudit?: boolean;
  storageMode?: "redis" | "local_memory" | "unconfigured" | null;
}

/**
 * Cột phải cố định trên Desktop (lấy cảm hứng Midday + OpenStatus):
 * Giúp người mới luôn nhìn rõ mình đang ở chặng nào trong 4 bước bảo vệ & cam kết "3 Không".
 */
export function JourneyRail({ hasCompletedAudit = false, storageMode }: JourneyRailProps) {
  const pathname = usePathname();
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);

  const isShieldArmed = Boolean(shieldSessionId) && hsmState !== "S0_IDLE";

  const steps = [
    {
      num: "01",
      title: "Kiểm tra trước khi vay",
      desc: "Soi ảnh hợp đồng, mã QR hoặc nhập nhanh 3 số.",
      href: "/",
      active: pathname === "/",
      done: hasCompletedAudit,
      icon: MagnifyingGlass,
    },
    {
      num: "02",
      title: "Bật Khiên Bảo Vệ 24h",
      desc: isShieldArmed ? "Khiên 24h đang hoạt động bảo vệ bạn." : "Chặn cuộc gọi mớm lời ngay sau khi nhận tiền.",
      href: "/shield",
      active: pathname === "/shield",
      done: isShieldArmed,
      icon: ShieldCheck,
    },
    {
      num: "03",
      title: "Mời Người Thân (0 lộ số tiền)",
      desc: linkedGuardian
        ? `Đã ghép đôi với ${linkedGuardian.guardianAlias}.`
        : "Người thân nhận cảnh báo khẩn, không thấy bạn vay bao nhiêu.",
      href: "/shield#family",
      active: pathname === "/guardian",
      done: Boolean(linkedGuardian),
      icon: UsersThree,
    },
    {
      num: "04",
      title: "Cấp Cứu 60 Phút Vàng",
      desc: "18 tổng đài ngân hàng NAPAS & tạo hồ sơ PDF ngay.",
      href: "/triage",
      active: pathname === "/triage",
      done: false,
      icon: FirstAidKit,
    },
  ];

  return (
    <aside className="space-y-4 lg:sticky lg:top-24">
      {/* Thẻ Bản đồ 4 bước bảo vệ */}
      <div className="surface-paper rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-border">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0B4F4A]">
              Lộ trình an toàn
            </p>
            <h2 className="mt-0.5 text-base font-extrabold text-foreground">
              4 bước bảo vệ khoản vay
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B2E0CE] bg-[#ECF8F3] px-2.5 py-1 text-[11px] font-bold text-[#157F5C]">
            <span className="size-1.5 rounded-full bg-[#157F5C]" />
            Sẵn sàng
          </span>
        </div>

        <ol className="mt-4 space-y-2">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <li key={step.num}>
                <Link
                  href={step.href}
                  className={cn(
                    "group flex items-start gap-3 rounded-xl border p-3 transition-all",
                    step.active
                      ? "border-[#0B4F4A]/35 bg-[#E7F3F1]/65 shadow-2xs"
                      : "border-transparent hover:border-border hover:bg-[#FAF8F4]"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors",
                      step.done
                        ? "bg-[#157F5C] text-white"
                        : step.active
                          ? "bg-[#0B4F4A] text-white"
                          : "bg-[#F1EDE4] text-[#0B4F4A]"
                    )}
                  >
                    {step.done ? (
                      <CheckCircle size={20} weight="fill" />
                    ) : (
                      <Icon size={20} weight="duotone" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={cn(
                          "text-sm font-bold leading-snug",
                          step.active ? "text-[#0B4F4A]" : "text-foreground"
                        )}
                      >
                        {step.title}
                      </p>
                      <span className="tabular-nums-mono text-[11px] font-semibold text-muted-foreground">
                        {step.num}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {step.desc}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Phiếu Cam Kết Quyền Riêng Tư "3 Không" */}
      <div className="surface-paper rounded-2xl p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Cam kết minh bạch · Luật 91/2025
        </p>
        <ul className="mt-3 space-y-2.5 text-xs text-foreground">
          <li className="flex items-start gap-2.5">
            <EyeSlash size={18} weight="duotone" className="mt-0.5 shrink-0 text-[#0B4F4A]" />
            <span>
              <strong>Không lưu ảnh gốc & CCCD:</strong> Hệ thống chỉ giữ kết quả tính toán đã ẩn
              thông tin nhạy cảm.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Wallet size={18} weight="duotone" className="mt-0.5 shrink-0 text-[#0B4F4A]" />
            <span>
              <strong>Không giữ tiền, không xin OTP:</strong> Người thân được ghép đôi tuyệt đối
              không thấy số tiền vay.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <LockKey size={18} weight="duotone" className="mt-0.5 shrink-0 text-[#0B4F4A]" />
            <span>
              <strong>Dùng ẩn danh 100%:</strong> Không cần đăng ký tài khoản, có thể xóa sạch dữ
              liệu chỉ bằng 1 chạm.
            </span>
          </li>
        </ul>

        {storageMode === "local_memory" && (
          <div className="mt-3.5 rounded-xl border border-border bg-[#FAF8F4] px-3 py-2 text-[11px] text-muted-foreground">
            Chế độ máy chủ cục bộ thông minh: Khiên 24h & ghép đôi đang vận hành tức thì trên bộ nhớ
            nội bộ.
          </div>
        )}
      </div>
    </aside>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check } from "@phosphor-icons/react";
import { Separator } from "@/components/ui/separator";
import { useVayShieldStore } from "@/stores/useVayShieldStore";
import { cn } from "@/lib/utils";

interface JourneyRailProps {
  hasCompletedAudit?: boolean;
  storageMode?: "redis" | "local_memory" | "unconfigured" | null;
}

const COMMITMENTS = [
  "Không lưu ảnh gốc và CCCD",
  "Không giữ tiền, không xin OTP",
  "Dùng ẩn danh, xóa dữ liệu bằng 1 chạm",
];

/**
 * Cột phải trên Desktop: 4 bước bảo vệ và các cam kết quyền riêng tư.
 */
export function JourneyRail({ hasCompletedAudit = false, storageMode }: JourneyRailProps) {
  const pathname = usePathname();
  const shieldSessionId = useVayShieldStore((s) => s.shieldSessionId);
  const hsmState = useVayShieldStore((s) => s.hsmState);
  const linkedGuardian = useVayShieldStore((s) => s.linkedGuardian);

  const isShieldArmed = Boolean(shieldSessionId) && hsmState !== "S0_IDLE";

  const steps = [
    {
      num: 1,
      title: "Kiểm tra trước khi vay",
      desc: "Soi ảnh hợp đồng, mã QR hoặc nhập nhanh vài số.",
      href: "/",
      active: pathname === "/",
      done: hasCompletedAudit,
    },
    {
      num: 2,
      title: "Bật Khiên 24h",
      desc: isShieldArmed
        ? "Khiên 24h đang bảo vệ bạn."
        : "Chặn cuộc gọi mớm lời ngay sau khi nhận tiền.",
      href: "/shield",
      active: pathname === "/shield",
      done: isShieldArmed,
    },
    {
      num: 3,
      title: "Mời người thân",
      desc: linkedGuardian
        ? `Đã ghép đôi với ${linkedGuardian.guardianAlias}.`
        : "Người thân nhận cảnh báo khẩn, không thấy số tiền bạn vay.",
      href: "/shield#family",
      active: pathname === "/guardian",
      done: Boolean(linkedGuardian),
    },
    {
      num: 4,
      title: "Cấp cứu 60 phút",
      desc: "Gọi tổng đài 18 ngân hàng và tạo hồ sơ PDF ngay.",
      href: "/triage",
      active: pathname === "/triage",
      done: false,
    },
  ];

  return (
    <aside className="space-y-6 lg:sticky lg:top-20">
      <section>
        <h2 className="type-heading text-foreground">Các bước bảo vệ</h2>
        <ol className="mt-4 space-y-4">
          {steps.map((step) => (
            <li key={step.num}>
              <Link
                href={step.href}
                aria-current={step.active ? "step" : undefined}
                className="flex items-start gap-3"
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                    step.done
                      ? "border-safe bg-safe text-white"
                      : step.active
                        ? "border-primary text-primary"
                        : "border-border text-muted-foreground"
                  )}
                >
                  {step.done ? <Check size={12} weight="bold" /> : step.num}
                </span>
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block text-sm font-medium",
                      step.active ? "text-primary" : "text-foreground"
                    )}
                  >
                    {step.title}
                  </span>
                  <span className="block text-sm text-muted-foreground">{step.desc}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <Separator />

      <section>
        <h2 className="type-heading text-foreground">Cam kết</h2>
        <ul className="mt-3 space-y-2">
          {COMMITMENTS.map((text) => (
            <li key={text} className="flex items-start gap-2 text-sm text-foreground">
              <Check size={16} weight="bold" className="mt-0.5 shrink-0 text-safe" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </section>

      {storageMode === "local_memory" && (
        <p className="text-xs text-muted-foreground">
          Đang chạy chế độ máy chủ cục bộ: Khiên 24h và ghép đôi lưu trong bộ nhớ nội bộ.
        </p>
      )}
    </aside>
  );
}

"use client";

import { OTPInput, type SlotProps } from "input-otp";
import { cn } from "@/lib/utils";

interface OtpCodeBoxesProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  maxLength?: number;
  ariaLabel?: string;
}

function CodeSlot({ char, hasFakeCaret, isActive }: SlotProps) {
  return (
    <div
      className={cn(
        "relative flex h-16 w-12 sm:h-[68px] sm:w-14 items-center justify-center rounded-2xl border-2 bg-card text-2xl sm:text-3xl font-extrabold tracking-widest tabular-nums-mono transition-all",
        isActive
          ? "border-[#0B4F4A] bg-[#E7F3F1]/40 text-[#0B4F4A] ring-4 ring-[#0B4F4A]/15"
          : char
            ? "border-[#0B4F4A]/50 text-foreground"
            : "border-border text-muted-foreground"
      )}
    >
      {char ?? <span className="text-border">·</span>}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-7 w-0.5 animate-pulse bg-[#0B4F4A]" />
        </div>
      )}
    </div>
  );
}

/**
 * 6 ô vuông lớn tách rời (guilhermerodz/input-otp) cho người thân nhập mã ghép đôi.
 * Tự chuyển chữ hoa, nhảy ô mượt, dán 1 chạm không nhầm lẫn (tối ưu người 50-65 tuổi).
 */
export function OtpCodeBoxes({
  value,
  onChange,
  disabled = false,
  maxLength = 6,
  ariaLabel = "Mã ghép đôi 6 ký tự",
}: OtpCodeBoxesProps) {
  return (
    <OTPInput
      value={value}
      onChange={(next) => onChange(next.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
      maxLength={maxLength}
      disabled={disabled}
      aria-label={ariaLabel}
      containerClassName="flex items-center justify-center gap-2 sm:gap-2.5"
      render={({ slots }) => (
        <>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {slots.slice(0, 3).map((slot, idx) => (
              <CodeSlot key={idx} {...slot} />
            ))}
          </div>
          <span className="text-lg font-bold text-muted-foreground/50 select-none" aria-hidden="true">
            –
          </span>
          <div className="flex items-center gap-1.5 sm:gap-2">
            {slots.slice(3, 6).map((slot, idx) => (
              <CodeSlot key={idx + 3} {...slot} />
            ))}
          </div>
        </>
      )}
    />
  );
}

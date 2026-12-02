"use client";

import { OTPInput, type SlotProps } from "input-otp";
import { cleanPairingCode } from "@/lib/pairing-code";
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
        "relative flex size-12 items-center justify-center rounded-md border bg-card font-mono type-title tabular-nums transition-colors",
        isActive
          ? "border-ring text-foreground ring-3 ring-ring/50"
          : char
            ? "border-input text-foreground"
            : "border-input text-muted-foreground"
      )}
    >
      {char ?? <span className="text-border">·</span>}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-6 w-0.5 bg-primary" />
        </div>
      )}
    </div>
  );
}

/**
 * 6 ô nhập mã ghép đôi (input-otp): tự chuyển chữ hoa, bỏ ký tự ngoài bảng chữ của mã
 * (I/O/0/1), hỗ trợ dán cả mã.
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
      onChange={(next) => onChange(cleanPairingCode(next, maxLength))}
      pasteTransformer={(pasted) => cleanPairingCode(pasted, maxLength)}
      maxLength={maxLength}
      disabled={disabled}
      aria-label={ariaLabel}
      containerClassName="flex items-center justify-center gap-2"
      render={({ slots }) => (
        <>
          <div className="flex items-center gap-1.5">
            {slots.slice(0, 3).map((slot, idx) => (
              <CodeSlot key={idx} {...slot} />
            ))}
          </div>
          <span className="text-muted-foreground select-none" aria-hidden="true">
            –
          </span>
          <div className="flex items-center gap-1.5">
            {slots.slice(3, 6).map((slot, idx) => (
              <CodeSlot key={idx + 3} {...slot} />
            ))}
          </div>
        </>
      )}
    />
  );
}

"use client";

import { useMemo, useState } from "react";
import { Command } from "cmdk";
import {
  Bank,
  CheckCircle,
  Copy,
  MagnifyingGlass,
  PhoneCall,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { VERIFIED_NAPAS_BANKS, type VerifiedBankOption } from "@/lib/microcopy";
import { cn } from "@/lib/utils";

const BANK_ALIASES: Record<string, string> = {
  "970436": "vcb vietcombank ngoai thuong",
  "970415": "ctg vietin vietinbank cong thuong",
  "970418": "bidv dau tu phat trien",
  "970405": "agri agribank nong nghiep",
  "970407": "tcb techcom techcombank ky thuong",
  "970422": "mb mbbank quan doi",
  "970416": "acb a chau",
  "970432": "vp vpbank thinh vuong",
  "970423": "tp tpbank tien phong",
  "970403": "stb sacom sacombank sai gon thuong tin",
  "970437": "hdb hdbank phat trien tphcm",
  "970441": "vib quoc te",
  "970443": "shb sai gon ha noi",
  "970431": "eib exim eximbank xuat nhap khau",
  "970426": "msb hang hai maritime",
  "970448": "ocb phuong dong",
  "970440": "seabank dong nam a",
  "970409": "bab bac a",
};

interface BankCommandPickerProps {
  selectedBin: string;
  onSelect: (bank: VerifiedBankOption) => void;
}

/**
 * Hộp tìm nhanh 18 ngân hàng NAPAS bằng cmdk (pacocoursey/cmdk).
 * Người đang hoảng loạn chỉ cần gõ "vcb", "mb", "tcb" là thấy ngay số tổng đài xác thực & gọi 1 chạm.
 */
export function BankCommandPicker({
  selectedBin,
  onSelect,
}: BankCommandPickerProps) {
  const [query, setQuery] = useState("");

  const selectedBank = useMemo(
    () => VERIFIED_NAPAS_BANKS.find((b) => b.bin === selectedBin) ?? VERIFIED_NAPAS_BANKS[0],
    [selectedBin]
  );

  const handleCopyHotline = async (bank: VerifiedBankOption) => {
    try {
      await navigator.clipboard.writeText(bank.hotline.replace(/\s+/g, ""));
      toast.success(`Đã sao chép tổng đài ${bank.shortName}: ${bank.hotline}`);
    } catch {
      toast.info(`Tổng đài ${bank.shortName}: ${bank.hotline}`);
    }
  };

  return (
    <div className="space-y-3">
      {/* Thẻ gọi khẩn cấp lớn nhất của ngân hàng đang chọn */}
      {selectedBank && (
        <div className="rounded-2xl border-2 border-[#C83E2B]/35 bg-[#FDF2F0] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#C83E2B] text-white">
                <Bank size={26} weight="duotone" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#C83E2B]">
                  Tổng đài chính thức đã đối chiếu · BIN {selectedBank.bin}
                </p>
                <p className="text-lg font-extrabold text-foreground">
                  {selectedBank.shortName}
                </p>
                <p className="tabular-nums-mono text-xl font-extrabold text-[#C83E2B]">
                  {selectedBank.hotline}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`tel:${selectedBank.hotline.replace(/\s+/g, "")}`}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#C83E2B] px-5 text-sm font-bold text-white shadow-xs transition-colors hover:bg-[#A93121]"
              >
                <PhoneCall size={20} weight="fill" />
                Gọi khóa tài khoản ngay
              </a>
              <button
                type="button"
                onClick={() => void handleCopyHotline(selectedBank)}
                className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[#F2C3BB] bg-white px-3.5 text-sm font-semibold text-[#C83E2B] transition-colors hover:bg-[#FDF2F0]"
              >
                <Copy size={18} weight="duotone" />
                Chép số
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hộp tìm kiếm CMDK */}
      <Command
        className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
        shouldFilter={true}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <MagnifyingGlass size={20} weight="duotone" className="shrink-0 text-muted-foreground" />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="Gõ tên ngân hàng của bạn (VD: VCB, MB, Techcombank, BIDV...)"
            className="h-9 w-full bg-transparent text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Xóa
            </button>
          )}
        </div>

        <Command.List className="max-h-60 overflow-y-auto p-1.5">
          <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
            Không thấy ngân hàng khớp &ldquo;{query}&rdquo;. Hãy gọi số in mặt sau thẻ ATM của bạn.
          </Command.Empty>
          {VERIFIED_NAPAS_BANKS.map((bank) => {
            const active = bank.bin === selectedBin;
            const searchValue = `${bank.shortName} ${bank.bin} ${bank.hotline} ${BANK_ALIASES[bank.bin] ?? ""}`;
            return (
              <Command.Item
                key={bank.bin}
                value={searchValue}
                onSelect={() => onSelect(bank)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors aria-selected:bg-secondary",
                  active && "bg-[#E7F3F1] text-[#0B4F4A]"
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-lg border text-xs font-bold tabular-nums-mono",
                      active
                        ? "border-[#0B4F4A]/30 bg-[#0B4F4A] text-white"
                        : "border-border bg-secondary/70 text-foreground"
                    )}
                  >
                    {bank.shortName.slice(0, 3).toUpperCase()}
                  </span>
                  <div>
                    <p className="font-bold leading-tight">{bank.shortName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums-mono">
                      Tổng đài: {bank.hotline}
                    </p>
                  </div>
                </div>
                {active ? (
                  <CheckCircle size={20} weight="fill" className="text-[#0B4F4A]" />
                ) : (
                  <span className="text-xs font-semibold text-muted-foreground">Chọn</span>
                )}
              </Command.Item>
            );
          })}
        </Command.List>
      </Command>
    </div>
  );
}

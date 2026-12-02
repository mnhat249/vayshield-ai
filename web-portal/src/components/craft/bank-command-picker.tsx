"use client";

import { useMemo, useState } from "react";
import { Command } from "cmdk";
import { Check, Copy, MagnifyingGlass, Phone } from "@phosphor-icons/react";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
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
 * Tìm nhanh 18 ngân hàng NAPAS bằng cmdk: gõ "vcb", "mb", "tcb" là thấy số tổng đài
 * đã đối chiếu, bấm gọi 1 chạm.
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
    <div className="space-y-4">
      {selectedBank && (
        <div className="space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Tổng đài chính thức đã đối chiếu · BIN {selectedBank.bin}
            </p>
            <p className="type-title">{selectedBank.shortName}</p>
            <p className="type-title tabular-nums text-danger">{selectedBank.hotline}</p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              href={`tel:${selectedBank.hotline.replace(/\s+/g, "")}`}
              className={cn(
                buttonVariants({ variant: "destructive", size: "lg" }),
                "w-full sm:w-auto"
              )}
            >
              <Phone size={20} />
              Gọi khóa tài khoản ngay
            </a>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => void handleCopyHotline(selectedBank)}
            >
              <Copy size={20} />
              Chép số
            </Button>
          </div>
        </div>
      )}

      <Command
        className="overflow-hidden rounded-lg border bg-popover text-popover-foreground"
        shouldFilter={true}
      >
        <div className="flex items-center gap-2 border-b px-3">
          <MagnifyingGlass size={20} className="shrink-0 text-muted-foreground" />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="Gõ tên ngân hàng của bạn (VD: VCB, MB, Techcombank, BIDV...)"
            className="h-11 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Xóa
            </button>
          )}
        </div>

        <Command.List className="max-h-60 overflow-y-auto p-1">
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
                  "flex h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 text-sm transition-colors aria-selected:bg-accent aria-selected:text-accent-foreground",
                  active && "bg-accent text-accent-foreground"
                )}
              >
                <span className="flex items-center gap-2">
                  {active ? (
                    <Check size={16} weight="bold" className="shrink-0 text-primary" />
                  ) : (
                    <Phone size={16} className="shrink-0 text-muted-foreground" />
                  )}
                  <span className="font-medium">{bank.shortName}</span>
                </span>
                <span className="tabular-nums text-muted-foreground">{bank.hotline}</span>
              </Command.Item>
            );
          })}
        </Command.List>
      </Command>
    </div>
  );
}

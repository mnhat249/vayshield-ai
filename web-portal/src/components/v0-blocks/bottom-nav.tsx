"use client";

import Link from "next/link";
import { ScanSearch, ShieldCheck, Siren } from "lucide-react";
import { cn } from "cn";

export type BottomNavTab = "audit" | "shield" | "triage";

interface BottomNavProps {
  activeTab: BottomNavTab;
  onSelectHomeTab?: (tab: "audit" | "shield") => void;
  shieldArmed?: boolean;
}

/**
 * Thanh điều hướng đáy cố định 64px (đúng 3 tab B2C, chuẩn Fitts's Law — File 5 v4.0 §3.1).
 * Không đưa link B2B (/workspace, /developers) vào thanh đáy của người đi vay.
 */
export function BottomNav({ activeTab, onSelectHomeTab, shieldArmed }: BottomNavProps) {
  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid h-16 max-w-2xl grid-cols-3">
        {onSelectHomeTab ? (
          <button
            type="button"
            onClick={() => onSelectHomeTab("audit")}
            aria-current={activeTab === "audit" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-950",
              activeTab === "audit"
                ? "text-emerald-800 bg-emerald-50/70"
                : "text-slate-600 hover:text-slate-950"
            )}
          >
            <ScanSearch className="size-6" aria-hidden="true" />
            <span>Kiểm tra vay</span>
          </button>
        ) : (
          <Link
            href="/"
            aria-current={activeTab === "audit" ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-950",
              activeTab === "audit"
                ? "text-emerald-800 bg-emerald-50/70"
                : "text-slate-600 hover:text-slate-950"
            )}
          >
            <ScanSearch className="size-6" aria-hidden="true" />
            <span>Kiểm tra vay</span>
          </Link>
        )}

        {onSelectHomeTab ? (
          <button
            type="button"
            onClick={() => onSelectHomeTab("shield")}
            aria-current={activeTab === "shield" ? "page" : undefined}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-950",
              activeTab === "shield"
                ? "text-emerald-800 bg-emerald-50/70"
                : "text-slate-600 hover:text-slate-950"
            )}
          >
            <span className="relative">
              <ShieldCheck className="size-6" aria-hidden="true" />
              {shieldArmed && (
                <span
                  aria-label="Khiên 24 giờ đang bật"
                  className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-emerald-600 ring-2 ring-white"
                />
              )}
            </span>
            <span>Khiên &amp; Gia đình</span>
          </button>
        ) : (
          <Link
            href="/?tab=shield"
            aria-current={activeTab === "shield" ? "page" : undefined}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-950",
              activeTab === "shield"
                ? "text-emerald-800 bg-emerald-50/70"
                : "text-slate-600 hover:text-slate-950"
            )}
          >
            <span className="relative">
              <ShieldCheck className="size-6" aria-hidden="true" />
              {shieldArmed && (
                <span
                  aria-label="Khiên 24 giờ đang bật"
                  className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-emerald-600 ring-2 ring-white"
                />
              )}
            </span>
            <span>Khiên &amp; Gia đình</span>
          </Link>
        )}

        <Link
          href="/triage"
          aria-current={activeTab === "triage" ? "page" : undefined}
          className={cn(
            "flex flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-slate-950",
            activeTab === "triage"
              ? "text-red-800 bg-red-50"
              : "text-red-700 hover:bg-red-50/60"
          )}
        >
          <Siren className="size-6" aria-hidden="true" />
          <span>Cấp cứu 60p</span>
        </Link>
      </div>
    </nav>
  );
}

"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "@phosphor-icons/react";
import { Skeleton } from "@/components/ui/skeleton";
import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";

function GuardianInner() {
  const params = useSearchParams();
  const initialCode = params.get("code") ?? "";
  return <GuardianWorkbench initialCode={initialCode} />;
}

export default function GuardianPage() {
  return (
    <div className="min-h-dvh bg-background pb-12">
      <header className="sticky top-0 z-30 border-b border-border bg-[#F8F6F1]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#0B4F4A] text-white shadow-xs">
              <ShieldCheck size={22} weight="duotone" />
            </span>
            <div>
              <p className="text-base font-extrabold leading-none text-foreground">
                VayShield · Người thân
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                Cổng bảo hộ gia đình 2 chiều
              </p>
            </div>
          </Link>

          <Link
            href="/"
            className="rounded-xl border border-border bg-white px-3 py-1.5 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            Trang chủ
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-xl px-4 py-7">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-3xl" />}>
          <GuardianInner />
        </Suspense>
      </main>
    </div>
  );
}

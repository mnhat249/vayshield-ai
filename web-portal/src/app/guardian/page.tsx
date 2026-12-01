"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { FamilyGuardianCard } from "@/components/v0-blocks/family-guardian-card";
import { Skeleton } from "@/components/ui/skeleton";

function GuardianContent() {
  const params = useSearchParams();
  const initialCode = params.get("code") ?? "";
  return <FamilyGuardianCard initialCode={initialCode} />;
}

export default function GuardianPage() {
  return (
    <div className="min-h-dvh bg-slate-50 pb-10">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-4">
          <Link
            href="/"
            className="flex items-center gap-2 font-extrabold text-slate-950 text-lg"
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <span>VayShield · Người thân</span>
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-xl px-4 py-6">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
          <GuardianContent />
        </Suspense>
      </main>
    </div>
  );
}

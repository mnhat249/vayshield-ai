"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "@phosphor-icons/react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";

function GuardianInner() {
  const params = useSearchParams();
  const initialCode = params.get("code") ?? "";
  const pushEscalationId = params.get("esc");
  return <GuardianWorkbench initialCode={initialCode} pushEscalationId={pushEscalationId} />;
}

export default function GuardianPage() {
  return (
    <div className="min-h-dvh bg-background pb-12">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 type-heading text-foreground">
            <ShieldCheck size={20} className="text-primary" aria-hidden="true" />
            VayShield · Người thân
          </Link>
          <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Trang chủ
          </Link>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-md px-4 py-8">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
          <GuardianInner />
        </Suspense>
      </main>
    </div>
  );
}

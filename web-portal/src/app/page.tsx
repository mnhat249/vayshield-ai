"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { AuditWorkbench } from "@/features/audit/audit-workbench";
import { resolveHomeRedirect } from "@/features/borrower/home-redirect";
import { BorrowerShell } from "@/features/borrower/borrower-shell";
import { captureVipCodeFromUrl } from "@/lib/vip-code";

function BorrowerHomeInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [hasAudit, setHasAudit] = useState(false);

  // Tương thích ngược với các link cũ ?tab=shield hoặc ?sandbox=1
  useEffect(() => {
    const target = resolveHomeRedirect(searchParams);
    // Cất mã ?vip= vào bộ nhớ tab + xoá khỏi URL TRƯỚC khi chuyển sang /demo
    captureVipCodeFromUrl();
    if (target) router.replace(target);
  }, [router, searchParams]);

  return (
    <BorrowerShell hasCompletedAudit={hasAudit}>
      <AuditWorkbench onAuditCompleted={setHasAudit} />
    </BorrowerShell>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl space-y-5 p-6">
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-80 w-full rounded-lg" />
        </div>
      }
    >
      <BorrowerHomeInner />
    </Suspense>
  );
}

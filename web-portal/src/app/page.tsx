"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { AuditWorkbench } from "@/features/audit/audit-workbench";
import { BorrowerShell } from "@/features/borrower/borrower-shell";

function BorrowerHomeInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [hasAudit, setHasAudit] = useState(false);

  // Tương thích ngược với các link cũ ?tab=shield hoặc ?sandbox=1
  useEffect(() => {
    if (searchParams.get("tab") === "shield") {
      router.replace("/shield");
    } else if (searchParams.get("sandbox") === "1") {
      router.replace("/demo");
    }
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
        <div className="mx-auto max-w-6xl space-y-5 p-6">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <Skeleton className="h-80 w-full rounded-3xl" />
        </div>
      }
    >
      <BorrowerHomeInner />
    </Suspense>
  );
}

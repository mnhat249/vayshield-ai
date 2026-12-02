"use client";

import { BorrowerShell } from "@/features/borrower/borrower-shell";
import { ShieldWorkbench } from "@/features/shield/shield-workbench";

export default function ShieldPage() {
  return (
    <BorrowerShell>
      <ShieldWorkbench />
    </BorrowerShell>
  );
}

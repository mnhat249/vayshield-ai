"use client";

import { BorrowerShell } from "@/features/borrower/borrower-shell";
import { TriageWorkbench } from "@/features/triage/triage-workbench";

export default function GoldenHourTriagePage() {
  return (
    <BorrowerShell>
      <TriageWorkbench />
    </BorrowerShell>
  );
}

"use client";

import { ApiReferenceReact } from "@scalar/api-reference-react";
import "@scalar/api-reference-react/style.css";

interface ScalarOpenApiViewerProps {
  specUrl: string;
}

export function ScalarOpenApiViewer({ specUrl }: ScalarOpenApiViewerProps) {
  return (
    <div className="min-h-[720px] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <ApiReferenceReact
        configuration={{
          url: specUrl,
          darkMode: true,
          hideDarkModeToggle: true,
        }}
      />
    </div>
  );
}

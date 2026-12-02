"use client";

import { ApiReferenceReact } from "@scalar/api-reference-react";
import "@scalar/api-reference-react/style.css";

interface ScalarOpenApiViewerProps {
  specUrl: string;
}

export function ScalarOpenApiViewer({ specUrl }: ScalarOpenApiViewerProps) {
  return (
    <div className="relative min-h-[480px] w-full overflow-hidden rounded-lg border bg-card">
      <p className="absolute inset-x-0 top-24 text-center text-sm text-muted-foreground">
        Đang tải tài liệu API…
      </p>
      <div className="relative">
      <ApiReferenceReact
        configuration={{
          url: specUrl,
          darkMode: false,
          hideDarkModeToggle: true,
        }}
      />
      </div>
    </div>
  );
}

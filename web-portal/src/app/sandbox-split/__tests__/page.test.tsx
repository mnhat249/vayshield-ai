import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { resolveHomeRedirect } from "@/features/borrower/home-redirect";

vi.mock("@/components/ui/resizable", () => ({
  ResizablePanelGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ResizablePanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ResizableHandle: () => null,
}));

import SandboxSplitViewPage from "../page";

describe("/sandbox-split", () => {
  it("EC-UX19: iframe và link của khung Người đi vay không dẫn tới /demo", () => {
    const { container } = render(<SandboxSplitViewPage />);
    const targets: string[] = [];
    container.querySelectorAll("iframe").forEach((f) => {
      const src = f.getAttribute("src") ?? "";
      if (f.getAttribute("title")?.includes("vay")) targets.push(src);
    });
    container.querySelectorAll("a").forEach((a) => {
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("/?")) targets.push(href);
    });
    expect(targets.length).toBeGreaterThanOrEqual(3);
    for (const t of targets) {
      const url = new URL(t, "http://localhost");
      expect(resolveHomeRedirect(url.searchParams)).not.toBe("/demo");
    }
  });
});

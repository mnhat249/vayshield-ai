import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/hooks/useGuardianWebSocket", () => ({ useGuardianWebSocket: () => undefined }));
vi.mock("@/hooks/useJourneyBootstrap", () => ({ useJourneyBootstrap: () => ({}) }));
vi.mock("@/hooks/useVietnameseVoice", () => ({ useVietnameseVoice: () => ({ speak: vi.fn() }) }));
vi.mock("@/components/craft/journey-rail", () => ({ JourneyRail: () => null }));
vi.mock("@/components/v0-blocks/onboarding-sheet", () => ({ PrivacySettingsDrawer: () => null }));
vi.mock("@/components/v0-blocks/shield-interception-modal", () => ({ ShieldInterceptionModal: () => null }));

import { BorrowerShell } from "../borrower-shell";

describe("BorrowerShell menu tổ chức", () => {
  it("nút mở menu không bị ẩn dưới 640px và menu có link /developers", () => {
    render(
      <BorrowerShell>
        <div />
      </BorrowerShell>,
    );
    const btn = screen.getByRole("button", { name: /Dành cho tổ chức/ });
    expect(btn.className).not.toMatch(/\bhidden\b/);
    fireEvent.click(btn);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/developers");
    expect(hrefs).toContain("/workspace");
  });
});

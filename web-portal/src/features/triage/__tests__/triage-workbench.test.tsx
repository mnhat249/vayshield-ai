import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-client", async (orig) => {
  const actual = await orig<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    createGoldenHourDossier: vi.fn().mockResolvedValue({
      dossier_id: "01945000-aaaa-7000-8000-000000000001",
      minutes_since_transfer: 15,
      golden_hour_remaining_minutes: 45,
      bank_freeze_hotlines: [],
      police_hotline: "113",
      steps_vi: ["Gọi ngân hàng để khóa tài khoản nhận."],
      police_report_draft_vi: "",
      pdf_available: false,
    }),
  };
});

import { TriageWorkbench } from "@/features/triage/triage-workbench";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
});

describe("B8 — số 113 là link gọi 1 chạm", () => {
  it("B8: police_hotline hiển thị dạng <a href=tel:113> có aria-label rõ", async () => {
    render(<TriageWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: /Tạo danh sách việc cần làm/i }));
    const link = await screen.findByRole("link", { name: /Gọi 113/i });
    expect(link).toHaveAttribute("href", "tel:113");
    expect(link).toHaveTextContent("113");
  });
});

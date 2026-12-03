import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

vi.mock("@/lib/api-client", async (orig) => {
  const actual = await orig<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    createSandboxSession: vi.fn(async (vip: string | null) => ({
      sandbox_session_token: "tok",
      sandbox_namespace: "ns",
      tier: vip ? "JUDGE_VIP" : "PUBLIC",
      expires_at: "2026-12-03T10:00:00Z",
      daily_budget_remaining_usd: 1,
    })),
    simulateSandboxEvent: vi.fn(async () => ({
      event_id: "01945000-1111-7222-8333-444455556666",
      resulting_hsm_state: "S0_IDLE",
    })),
  };
});

import { DemoPortal } from "@/features/demo/demo-portal";
import { createSandboxSession } from "@/lib/api-client";
import { clearVipCode } from "@/lib/vip-code";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

beforeEach(() => {
  clearVipCode();
  vi.mocked(createSandboxSession).mockClear();
  useVayShieldStore.getState().deactivateSandbox();
});

async function runScenario() {
  render(<DemoPortal />);
  fireEvent.click(screen.getByRole("button", { name: "Chạy kịch bản lừa đảo" }));
  await waitFor(() => expect(createSandboxSession).toHaveBeenCalledTimes(1));
}

describe("/demo — link giám khảo ?vip=", () => {
  it("/demo?vip=<mã> → createSandboxSession nhận mã, URL sạch, hiện làn JUDGE_VIP", async () => {
    window.history.replaceState(null, "", "/demo?vip=ma-to-a4");
    await runScenario();

    expect(createSandboxSession).toHaveBeenCalledWith("ma-to-a4");
    expect(window.location.search).toBe("");
    expect(await screen.findByText("Làn JUDGE_VIP")).toBeInTheDocument();
  });

  it("/demo không mã → createSandboxSession(null), làn PUBLIC", async () => {
    window.history.replaceState(null, "", "/demo");
    await runScenario();

    expect(createSandboxSession).toHaveBeenCalledWith(null);
    expect(await screen.findByText("Làn PUBLIC")).toBeInTheDocument();
  });
});

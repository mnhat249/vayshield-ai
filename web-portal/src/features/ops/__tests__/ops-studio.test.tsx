import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock("@/hooks/useOpsLiveFeed", () => ({
  useOpsLiveFeed: () => ({ status: "idle" }),
}));
vi.mock("@/components/v0-blocks/mule-network-flow", () => ({
  MuleNetworkFlow: () => null,
}));

import { OpsStudio } from "@/features/ops/ops-studio";
import { OFFLINE_SIMULATED_CLUSTERS } from "@/lib/ops-api";
import { useOpsStore } from "@/stores/useOpsStore";

const LABEL = "[Dữ liệu Mô phỏng Thực tiễn]";

function countLabel(): number {
  return (document.body.textContent ?? "").split(LABEL).length - 1;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const TOKEN_BODY = {
  access_token: "tok",
  refresh_token: "ref",
  expires_in: 900,
  roles: ["FRAUD_ANALYST"],
};

let fetchMock: ReturnType<typeof vi.fn>;

function calledPaths(): string[] {
  return fetchMock.mock.calls.map((c) => new URL(String(c[0]), "http://x").pathname);
}

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

beforeEach(() => {
  useOpsStore.getState().logout();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

describe("B7 — nút 1 chạm không tràn ngang ở 390px", () => {
  it("B7: nút cho phép xuống dòng (whitespace-normal, h-auto)", () => {
    render(<OpsStudio />);
    const btn = screen.getByRole("button", { name: /Mở ngay 1 chạm/i });
    expect(btn.className).toContain("whitespace-normal");
    expect(btn.className).toContain("h-auto");
  });
});

describe("B9 — 1 chạm gọi API ops thật (EC-OPS16)", () => {
  it("EC-OPS16 B9: 1 chạm đăng nhập + gọi mule-clusters, hiển thị dữ liệu backend, không có nhãn mô phỏng", async () => {
    const real = {
      ...OFFLINE_SIMULATED_CLUSTERS[0],
      cluster_id: "01945000-0001-7000-8000-0000000000aa",
      campaign_label: "Chiến dịch thật từ backend",
      is_simulated_seed: false,
    };
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/ops/auth/token")) return jsonResponse(200, TOKEN_BODY);
      if (String(url).includes("/ops/mule-clusters")) {
        return jsonResponse(200, { items: [real], next_cursor: null });
      }
      return jsonResponse(404, {});
    });
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    await waitFor(() =>
      expect(screen.getAllByText("Chiến dịch thật từ backend").length).toBeGreaterThan(0)
    );
    const paths = calledPaths();
    expect(paths).toContain("/api/v1/ops/auth/token");
    expect(paths).toContain("/api/v1/ops/mule-clusters");
    expect(countLabel()).toBe(0);
    expect(screen.queryByTestId("ops-simulation-notice")).not.toBeInTheDocument();
  });

  it("EC-OPS16 B9: backend 503 -> rơi về mô phỏng, nhãn mỗi cụm đúng 1 lần + thông điệp rõ", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/ops/auth/token")) return jsonResponse(200, TOKEN_BODY);
      return jsonResponse(503, { error: { code: "SERVICE_DEGRADED", message_vi: "Tạm hạ cấp" } });
    });
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    expect(await screen.findByTestId("ops-simulation-notice")).toHaveTextContent(/mô phỏng/i);
    expect(calledPaths()).toContain("/api/v1/ops/mule-clusters");
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);
  });

  it("EC-OPS16 B9: đăng nhập lỗi (mạng/401) -> chế độ mô phỏng có thông điệp, không crash", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    expect(await screen.findByTestId("ops-simulation-notice")).toHaveTextContent(/mô phỏng/i);
    expect(calledPaths().length).toBeGreaterThan(0);
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);
  });
});

describe("B10 — nhãn mô phỏng không lặp", () => {
  it("EC-OPS16 B10: mỗi cụm mô phỏng chỉ 1 nhãn, kể cả sau khi mở hồ sơ tài khoản mồi", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    await screen.findByTestId("ops-simulation-notice");
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);

    const nodeBtn = screen.getAllByRole("button", { name: /\*\*\*\*/ })[0];
    fireEvent.click(nodeBtn);
    await screen.findByText(/Hồ sơ Tài khoản Mồi/);
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/\[Dữ liệu Mô phỏng Thực tiễn\]\s*\[Dữ liệu Mô phỏng Thực tiễn\]/);
  });
});

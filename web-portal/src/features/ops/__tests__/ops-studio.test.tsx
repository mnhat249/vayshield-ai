import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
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
  toastError.mockClear();
  window.history.replaceState(null, "", "/");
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

function tokenRequestBodies(): Array<{ judge_access_code?: string }> {
  return fetchMock.mock.calls
    .filter((c) => String(c[0]).includes("/ops/auth/token"))
    .map((c) => JSON.parse(String((c[1] as RequestInit).body)));
}

async function loginWithCode(code: string) {
  fireEvent.change(screen.getByLabelText(/Mã truy cập nhanh/i), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: /Đăng nhập bằng Mã tác nghiệp/i }));
}

describe("B9 — phiên Ops (EC-OPS16)", () => {
  it("EC-OPS16 B9: có mã -> gọi token với đúng mã người nhập + mule-clusters, hiển thị dữ liệu backend", async () => {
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
    await loginWithCode("ma-giam-khao-1");
    await waitFor(() =>
      expect(screen.getAllByText("Chiến dịch thật từ backend").length).toBeGreaterThan(0)
    );
    expect(tokenRequestBodies()).toEqual([
      { grant_type: "judge_quick_login", judge_access_code: "ma-giam-khao-1" },
    ]);
    expect(calledPaths()).toContain("/api/v1/ops/mule-clusters");
    expect(countLabel()).toBe(0);
    expect(screen.queryByTestId("ops-simulation-notice")).not.toBeInTheDocument();
  });

  it("EC-OPS16 B9: có mã + backend mule-clusters 503 -> mô phỏng, nhãn mỗi cụm đúng 1 lần + thông điệp rõ", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/ops/auth/token")) return jsonResponse(200, TOKEN_BODY);
      return jsonResponse(503, { error: { code: "SERVICE_DEGRADED", message_vi: "Tạm hạ cấp" } });
    });
    render(<OpsStudio />);
    await loginWithCode("ma-giam-khao-1");
    expect(await screen.findByTestId("ops-simulation-notice")).toHaveTextContent(/mô phỏng/i);
    expect(calledPaths()).toContain("/api/v1/ops/mule-clusters");
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);
  });

  it("EC-OPS16 B9: 1 chạm KHÔNG có mã -> không gọi /ops/auth/token, vào mô phỏng có thông báo", async () => {
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    expect(await screen.findByTestId("ops-simulation-notice")).toHaveTextContent(/mô phỏng/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);
  });

  it("EC-OPS16 B9: mã sai + 401 -> toast lỗi, giữ khóa, KHÔNG sang mô phỏng", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(401, { error: { code: "UNAUTHORIZED", message_vi: "Mã không hợp lệ" } })
    );
    render(<OpsStudio />);
    await loginWithCode("ma-sai");
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /Mở ngay 1 chạm/i })).toBeInTheDocument();
    expect(screen.queryByTestId("ops-simulation-notice")).not.toBeInTheDocument();
    expect(countLabel()).toBe(0);
  });

  it("EC-OPS16 B9: có mã nhưng mất mạng -> chế độ mô phỏng nói rõ chưa kết nối, không crash", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<OpsStudio />);
    await loginWithCode("ma-giam-khao-1");
    expect(await screen.findByTestId("ops-simulation-notice")).toHaveTextContent(
      /Chưa kết nối được máy chủ/
    );
    expect(toastError).not.toHaveBeenCalled();
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);
  });

  it("EC-OPS16 B9: fragment #judge=<mã> -> gọi token với đúng mã và xoá fragment khỏi URL", async () => {
    window.history.replaceState(null, "", "/workspace#judge=frag-code-9");
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("/ops/auth/token")) return jsonResponse(200, TOKEN_BODY);
      return jsonResponse(200, { items: [], next_cursor: null });
    });
    render(<OpsStudio />);
    await waitFor(() => expect(tokenRequestBodies()).toHaveLength(1));
    expect(tokenRequestBodies()[0].judge_access_code).toBe("frag-code-9");
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/workspace");
  });

  it("B9: mã giám khảo không nằm trong bundle (không đọc biến NEXT_PUBLIC)", () => {
    const needle = ["NEXT_PUBLIC", "JUDGE_OPS_CODE"].join("_");
    const src = readFileSync("src/features/ops/ops-studio.tsx", "utf8");
    expect(src).not.toContain(needle);
  });
});

describe("B10 — nhãn mô phỏng không lặp", () => {
  it("EC-OPS16 B10: mỗi cụm mô phỏng chỉ 1 nhãn; hộp thoại Copilot chỉ 1 nhãn", async () => {
    render(<OpsStudio />);
    fireEvent.click(screen.getByRole("button", { name: /Mở ngay 1 chạm/i }));
    await screen.findByTestId("ops-simulation-notice");
    expect(countLabel()).toBe(OFFLINE_SIMULATED_CLUSTERS.length);

    fireEvent.click(screen.getAllByRole("button", { name: /\*\*\*\*/ })[0]);
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText(/Hồ sơ Tài khoản Mồi/);
    expect((dialog.textContent ?? "").split(LABEL).length - 1).toBe(1);
  });
});

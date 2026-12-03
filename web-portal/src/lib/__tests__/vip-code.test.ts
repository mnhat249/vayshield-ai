import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSandboxSession } from "@/lib/api-client";
import {
  VIP_SESSION_KEY,
  captureVipCodeFromUrl,
  clearVipCode,
  getVipCode,
} from "@/lib/vip-code";

const SESSION_RESPONSE = {
  sandbox_session_token: "tok",
  sandbox_namespace: "ns",
  tier: "JUDGE_VIP",
  expires_at: "2026-12-03T10:00:00Z",
  daily_budget_remaining_usd: 1,
};

function mockFetch() {
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(SESSION_RESPONSE), { status: 200 })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentVipCode(fetchMock: ReturnType<typeof mockFetch>): unknown {
  const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
  return (JSON.parse(String(init.body)) as { vip_code: unknown }).vip_code;
}

beforeEach(() => {
  clearVipCode();
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Mã VIP giám khảo (?vip=) → JUDGE_VIP", () => {
  it("có ?vip= → đọc mã, gửi đúng vip_code khi tạo phiên Sandbox", async () => {
    window.history.replaceState(null, "", "/demo?vip=giam-khao-42");
    const fetchMock = mockFetch();

    await createSandboxSession(captureVipCodeFromUrl());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toMatch(
      /\/api\/v1\/sandbox\/sessions$/
    );
    expect(sentVipCode(fetchMock)).toBe("giam-khao-42");
  });

  it("không có ?vip= → vip_code: null (làn PUBLIC)", async () => {
    window.history.replaceState(null, "", "/demo");
    const fetchMock = mockFetch();

    await createSandboxSession(captureVipCodeFromUrl());

    expect(sentVipCode(fetchMock)).toBeNull();
  });

  it("xoá ?vip= khỏi thanh địa chỉ, giữ nguyên tham số khác và fragment", () => {
    window.history.replaceState(null, "", "/?sandbox=1&vip=abc%20123#x");

    expect(captureVipCodeFromUrl()).toBe("abc 123");
    expect(window.location.search).toBe("?sandbox=1");
    expect(window.location.hash).toBe("#x");
    expect(window.location.href).not.toContain("vip");
  });

  it("giữ mã sau khi URL đã sạch (đi tiếp sang /demo) và chỉ trong sessionStorage", () => {
    window.history.replaceState(null, "", "/?vip=ma-a4");
    captureVipCodeFromUrl();
    window.history.replaceState(null, "", "/demo");

    expect(captureVipCodeFromUrl()).toBe("ma-a4");
    expect(window.sessionStorage.getItem(VIP_SESSION_KEY)).toBe("ma-a4");
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("ma-a4");
  });

  it("mã rỗng hoặc dài hơn 64 ký tự (maxLength hợp đồng) bị bỏ qua nhưng vẫn xoá khỏi URL", () => {
    window.history.replaceState(null, "", `/demo?vip=${"x".repeat(65)}`);
    expect(captureVipCodeFromUrl()).toBeNull();
    expect(window.location.search).toBe("");

    window.history.replaceState(null, "", "/demo?vip=");
    expect(captureVipCodeFromUrl()).toBeNull();
    expect(getVipCode()).toBeNull();
  });
});

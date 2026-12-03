import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  armShield24h: vi.fn(),
  initFamilyPairing: vi.fn(),
  escalateShieldEmergency: vi.fn(),
  evaluateShieldResponse: vi.fn(),
  ApiClientError: class ApiClientError extends Error {
    status = 0;
  },
}));
vi.mock("@/lib/api-client", () => api);
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

import { ShieldInterceptionModal } from "@/components/v0-blocks/shield-interception-modal";
import { ShieldWorkbench } from "@/features/shield/shield-workbench";
import { useEscalationStore } from "@/stores/useEscalationStore";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const ESC = "01945000-1111-7222-8333-444455556666";
const SESSION = "01945000-2222-7222-8333-444455556666";

beforeEach(() => {
  useEscalationStore.getState().reset();
  useVayShieldStore.getState().resetAllLocalData();
  Object.values(api).forEach((f) => typeof f === "function" && "mockReset" in f && f.mockReset());
});

describe("Khiên 24h — dòng thời gian báo động phía người vay", () => {
  it("chưa báo động thì không hiện timeline", () => {
    render(<ShieldWorkbench />);
    expect(screen.queryByRole("region", { name: /Báo động gần nhất/ })).not.toBeInTheDocument();
  });

  it("EVENT_ESCALATION_ACKNOWLEDGED → hiện ai đã xác nhận, sau bao lâu, SMS đã hủy", () => {
    render(<ShieldWorkbench />);
    const raised = new Date(Date.now() - 2000).toISOString();
    act(() => {
      useEscalationStore.getState().startEscalation(ESC, raised);
      useEscalationStore.getState().receiveAck(
        {
          escalation_id: ESC,
          guardian_alias: "Con trai",
          ack_latency_ms: 87,
          message_vi: "Con trai đã nhận được cảnh báo và đang liên hệ với bạn!",
        },
        new Date(Date.parse(raised) + 87).toISOString()
      );
    });
    const region = screen.getByRole("region", { name: /Báo động gần nhất tới người thân/ });
    expect(region).toHaveTextContent("Con trai xác nhận sau 87 ms.");
    expect(region.querySelector('[data-step="FALLBACK"]')?.getAttribute("data-status")).toBe(
      "cancelled"
    );
  });

  it("EVENT_ESCALATION_FALLBACK (ACK_TIMEOUT) → hiện đã gửi SMS dự phòng", () => {
    render(<ShieldWorkbench />);
    act(() => {
      useEscalationStore.getState().startEscalation(ESC, new Date(Date.now() - 11_000).toISOString());
      useEscalationStore.getState().receiveFallback({
        escalation_id: ESC,
        channel: "SMS",
        reason: "ACK_TIMEOUT",
        message_vi: "Chưa thấy người thân phản hồi",
      });
    });
    const region = screen.getByRole("region", { name: /Báo động gần nhất/ });
    expect(region).toHaveTextContent(/Đã gửi tin nhắn SMS khẩn/);
    expect(region.querySelector('[data-step="ACK"]')?.getAttribute("data-status")).toBe("failed");
  });

  it("ACK tới trước phản hồi HTTP 202 của /shield/escalate: không bị ghi đè mất", () => {
    const s = useEscalationStore.getState();
    s.receiveAck({ escalation_id: ESC, guardian_alias: "Con gái", ack_latency_ms: 60, message_vi: "ok" });
    s.startEscalation(ESC, new Date().toISOString());
    const rec = useEscalationStore.getState().records[ESC];
    expect(rec.ackBy).toBe("Con gái");
    expect(useEscalationStore.getState().latestId).toBe(ESC);
  });
});

describe("Hộp thoại 15 giây → Báo người thân → timeline sống trong hộp thoại", () => {
  it("gọi /shield/escalate thật với session_id của Khiên, rồi hiện timeline khi người thân ACK", async () => {
    api.escalateShieldEmergency.mockResolvedValue({
      escalation_id: ESC,
      status: "PENDING_ACK",
      channels_attempted: ["WEBSOCKET"],
      guardians_targeted: 1,
      ack_deadline_at: new Date(Date.now() + 10_000).toISOString(),
    });
    useVayShieldStore.getState().openInterception({
      sessionId: SESSION,
      audioCallState: "ACTIVE_VOIP",
      screenShareDetected: false,
      reasonHeadline: "Đang có cuộc gọi lạ",
    });
    render(<ShieldInterceptionModal auth={{}} onSpeak={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /người thân/i, hidden: false }));
    await waitFor(() => expect(api.escalateShieldEmergency).toHaveBeenCalledTimes(1));
    const [body] = api.escalateShieldEmergency.mock.calls[0];
    expect(body).toMatchObject({ session_id: SESSION, reason: "COERCION_DETECTED" });

    await screen.findByRole("region", { name: /Đường đi của báo động/ });
    act(() =>
      useEscalationStore.getState().receiveAck({
        escalation_id: ESC,
        guardian_alias: "Con trai",
        ack_latency_ms: 42,
        message_vi: "ok",
      })
    );
    expect(screen.getByRole("region", { name: /Đường đi của báo động/ })).toHaveTextContent(
      "Con trai xác nhận sau 42 ms."
    );
  });
});

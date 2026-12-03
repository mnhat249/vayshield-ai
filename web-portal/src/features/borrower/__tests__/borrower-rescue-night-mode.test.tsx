import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EscalationAcknowledgedPayload,
  RescueCardDeliveredPayload,
} from "@/lib/sse-types";

type Opts = {
  onRescueCard?: (c: RescueCardDeliveredPayload, sentAt?: string) => void;
  onEscalationAck?: (a: EscalationAcknowledgedPayload) => void;
};
const hook = vi.hoisted(() => ({ last: null as Opts | null }));
const speak = vi.hoisted(() => vi.fn());
const toastFns = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: () => "/shield" }));
vi.mock("@/hooks/useGuardianWebSocket", () => ({
  useGuardianWebSocket: (o: Opts) => {
    hook.last = o;
    return { status: "connected" };
  },
}));
vi.mock("@/hooks/useJourneyBootstrap", () => ({ useJourneyBootstrap: () => ({}) }));
vi.mock("@/hooks/useVietnameseVoice", () => ({ useVietnameseVoice: () => ({ speak }) }));
vi.mock("@/components/craft/journey-rail", () => ({ JourneyRail: () => null }));
vi.mock("@/components/v0-blocks/onboarding-sheet", () => ({ PrivacySettingsDrawer: () => null }));
vi.mock("@/components/v0-blocks/shield-interception-modal", () => ({
  ShieldInterceptionModal: () => null,
}));
vi.mock("sonner", () => ({ toast: toastFns }));

import { BorrowerShell } from "../borrower-shell";
import { useEscalationStore } from "@/stores/useEscalationStore";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

const card: RescueCardDeliveredPayload = {
  rescue_card_id: "01945000-bbbb-7222-8333-444455556666",
  escalation_id: null,
  card_type: "CALL_ME_NOW",
  guardian_alias: "Con trai",
  message_vi: "Mẹ ơi dừng lại, con gọi ngay!",
  tts_script_vi: "Mẹ ơi dừng lại",
};

beforeEach(() => {
  hook.last = null;
  speak.mockReset();
  Object.values(toastFns).forEach((f) => f.mockReset());
  useVayShieldStore.getState().resetAllLocalData();
  useEscalationStore.getState().reset();
  render(
    <BorrowerShell>
      <div />
    </BorrowerShell>
  );
});

describe("Người vay nhận Thẻ Giải cứu qua WebSocket", () => {
  it("thẻ mới: hiện banner + đọc to bằng giọng tiếng Việt", () => {
    act(() => hook.last?.onRescueCard?.(card, new Date().toISOString()));
    expect(useVayShieldStore.getState().incomingRescueCard?.rescue_card_id).toBe(card.rescue_card_id);
    expect(speak).toHaveBeenCalledWith("Mẹ ơi dừng lại", { force: true });
  });

  it("S2-EC45: thẻ cũ > 45 phút phát lại khi máy nối mạng → KHÔNG đọc to, chỉ báo im lặng", () => {
    act(() =>
      hook.last?.onRescueCard?.(card, new Date(Date.now() - 2 * 3_600_000).toISOString())
    );
    expect(speak).not.toHaveBeenCalled();
    expect(useVayShieldStore.getState().incomingRescueCard).toBeNull();
    expect(toastFns.info).toHaveBeenCalledWith(
      expect.stringMatching(/Tin nhắn cũ từ Con trai lúc .* mất mạng/),
      expect.anything()
    );
  });

  it("EVENT_ESCALATION_ACKNOWLEDGED được ghi vào dòng thời gian (ai, sau bao lâu)", () => {
    act(() =>
      hook.last?.onEscalationAck?.({
        escalation_id: "01945000-1111-7222-8333-444455556666",
        guardian_alias: "Con trai",
        ack_latency_ms: 12,
        message_vi: "Con trai đã nhận được cảnh báo",
      })
    );
    const rec = useEscalationStore.getState().records["01945000-1111-7222-8333-444455556666"];
    expect(rec).toMatchObject({ ackBy: "Con trai", ackLatencyMs: 12 });
    expect(toastFns.success).toHaveBeenCalledWith("Con trai đã nhận được cảnh báo");
  });
});

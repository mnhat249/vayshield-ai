import { describe, expect, it } from "vitest";
import {
  ACK_TIMEOUT_S,
  STALE_ALERT_AFTER_MS,
  applyAck,
  applyFallback,
  buildEscalationTimeline,
  digestFromStaleAlert,
  isStaleAlert,
  mergeAlertDigest,
  type EscalationRecord,
} from "@/lib/escalation-timeline";
import type { EmergencyAlertPayload } from "@/lib/sse-types";

const ESC = "01945000-1111-7222-8333-444455556666";
const T0 = Date.parse("2026-12-03T02:00:00.000Z");
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();

function stepOf(rec: EscalationRecord, key: string, now = T0 + 1000) {
  const step = buildEscalationTimeline(rec, now).find((s) => s.key === key);
  if (!step) throw new Error(`thiếu bước ${key}`);
  return step;
}

describe("buildEscalationTimeline — chuỗi WS → Push → ACK → SMS (File 4 §4.2(C))", () => {
  it("luôn đủ 5 bước theo đúng thứ tự contracts x-escalation-cascade", () => {
    const steps = buildEscalationTimeline({ escalationId: ESC, raisedAt: iso(0) }, T0);
    expect(steps.map((s) => s.key)).toEqual(["RAISED", "WEBSOCKET", "WEB_PUSH", "ACK", "FALLBACK"]);
    expect(steps[0].status).toBe("done");
  });

  it("vừa phát: ACK đang chờ, đếm ngược đúng 10 giây, SMS chưa gửi", () => {
    const rec: EscalationRecord = { escalationId: ESC, raisedAt: iso(0) };
    const ack = stepOf(rec, "ACK", T0 + 3_000);
    expect(ack.status).toBe("waiting");
    expect(ack.detail).toContain(`còn ${ACK_TIMEOUT_S - 3} giây`);
    expect(stepOf(rec, "FALLBACK").status).toBe("waiting");
  });

  it("người thân ACK trong 10 giây qua WS → hiện ai/lúc nào/độ trễ và SMS bị hủy", () => {
    const rec: EscalationRecord = {
      escalationId: ESC,
      raisedAt: iso(0),
      wsDeliveredAt: iso(40),
      ackAt: iso(95),
      ackBy: "Con trai",
      ackLatencyMs: 95,
    };
    expect(stepOf(rec, "WEBSOCKET")).toMatchObject({ status: "done", at: iso(40) });
    const ack = stepOf(rec, "ACK");
    expect(ack).toMatchObject({ status: "done", at: iso(95) });
    expect(ack.detail).toBe("Con trai xác nhận sau 95 ms.");
    expect(stepOf(rec, "WEB_PUSH").status).toBe("skipped");
    expect(stepOf(rec, "FALLBACK").status).toBe("cancelled");
  });

  it("độ trễ ACK tự tính từ giờ phát nếu server không gửi ack_latency_ms", () => {
    const rec: EscalationRecord = { escalationId: ESC, raisedAt: iso(0), ackAt: iso(1500) };
    expect(stepOf(rec, "ACK").detail).toMatch(/Người thân xác nhận sau 1,5 giây/);
  });

  it("quá 10 giây không ACK → SMS dự phòng đã gửi, bước ACK báo trượt", () => {
    const rec = applyFallback(
      { escalationId: ESC, raisedAt: iso(0), wsDeliveredAt: iso(30) },
      { escalation_id: ESC, channel: "SMS", reason: "ACK_TIMEOUT", message_vi: "x" },
      iso(10_050)
    );
    expect(stepOf(rec, "ACK", T0 + 11_000)).toMatchObject({ status: "failed" });
    const fb = stepOf(rec, "FALLBACK", T0 + 11_000);
    expect(fb).toMatchObject({ status: "done", at: iso(10_050) });
    expect(fb.detail).toContain("tin nhắn SMS");
  });

  it("máy người thân không mở app (NO_LIVE_SOCKET) → bước WS báo không tới, gửi email", () => {
    const rec = applyFallback(
      { escalationId: ESC, raisedAt: iso(0) },
      { escalation_id: ESC, channel: "EMAIL", reason: "NO_LIVE_SOCKET", message_vi: "x" },
      iso(120)
    );
    expect(stepOf(rec, "WEBSOCKET").status).toBe("failed");
    expect(stepOf(rec, "FALLBACK").detail).toContain("email");
  });

  it("EC-DB14: Push hết hạn 410 → bước Thông báo đẩy báo không tới", () => {
    const rec = applyFallback(
      { escalationId: ESC, raisedAt: iso(0) },
      { escalation_id: ESC, channel: "SMS", reason: "PUSH_EXPIRED_410", message_vi: "x" },
      iso(200)
    );
    expect(stepOf(rec, "WEB_PUSH").status).toBe("failed");
  });

  it("người thân mở trang từ thông báo đẩy → bước Push xong", () => {
    const rec: EscalationRecord = { escalationId: ESC, raisedAt: iso(0), openedFromPush: true };
    expect(stepOf(rec, "WEB_PUSH").status).toBe("done");
  });

  it("ACK muộn sau khi SMS đã gửi: không ghi 'đã hủy' sai sự thật", () => {
    const rec: EscalationRecord = {
      escalationId: ESC,
      raisedAt: iso(0),
      ackAt: iso(30_000),
      fallback: { channel: "SMS", reason: "ACK_TIMEOUT", at: iso(10_010) },
    };
    expect(stepOf(rec, "FALLBACK").status).toBe("done");
    expect(stepOf(rec, "ACK").status).toBe("done");
  });
});

describe("applyAck — bản ghi phía người vay", () => {
  const ack = {
    escalation_id: ESC,
    guardian_alias: "Con gái",
    ack_latency_ms: 80,
    message_vi: "Con gái đã nhận được cảnh báo",
  };

  it("ACK tới TRƯỚC phản hồi HTTP 202: suy ra giờ phát từ độ trễ", () => {
    const rec = applyAck(undefined, ack, iso(80));
    expect(rec).toMatchObject({ ackBy: "Con gái", ackLatencyMs: 80, raisedAt: iso(0) });
  });

  it("chỉ người thân đầu tiên được ghi nhận", () => {
    const first = applyAck({ escalationId: ESC, raisedAt: iso(0) }, ack, iso(80));
    const second = applyAck(first, { ...ack, guardian_alias: "Chị gái" }, iso(500));
    expect(second.ackBy).toBe("Con gái");
    expect(second.ackAt).toBe(iso(80));
  });
});

describe("S2-EC45 chế độ đêm: gom tin cũ > 45 phút", () => {
  it("S2-EC45: đúng 45 phút chưa là tin cũ, 45 phút + 1ms là tin cũ", () => {
    expect(isStaleAlert(iso(0), T0 + STALE_ALERT_AFTER_MS)).toBe(false);
    expect(isStaleAlert(iso(0), T0 + STALE_ALERT_AFTER_MS + 1)).toBe(true);
    expect(isStaleAlert("không-phải-ngày", T0)).toBe(false);
  });

  it("S2-EC45: nhiều bản tin gộp thành 1, đếm cộng dồn và giữ mốc cũ nhất", () => {
    const a = { stale_alert_count: 2, oldest_raised_at: iso(-3_600_000), summary_vi: "a" };
    const b = { stale_alert_count: 1, oldest_raised_at: iso(-7_200_000), summary_vi: "b" };
    const merged = mergeAlertDigest(a, b);
    expect(merged.stale_alert_count).toBe(3);
    expect(merged.oldest_raised_at).toBe(iso(-7_200_000));
    expect(merged.summary_vi).toContain("3 cảnh báo cũ");
    expect(mergeAlertDigest(null, b)).toBe(b);
  });

  it("S2-EC45: cảnh báo cũ lọt tới máy đổi thành 1 mục tóm tắt", () => {
    const alert: EmergencyAlertPayload = {
      escalation_id: ESC,
      borrower_display_label: "Mẹ",
      hsm_state: "S7_ESCALATED_SCAM_CONFIRMED",
      detected_axes: ["C7"],
      headline_vi: "h",
      body_vi: "b",
      raised_at: iso(-50 * 60_000),
      require_ack: true,
    };
    expect(digestFromStaleAlert(alert)).toMatchObject({
      stale_alert_count: 1,
      oldest_raised_at: alert.raised_at,
    });
  });
});

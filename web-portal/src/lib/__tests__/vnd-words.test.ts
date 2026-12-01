import { describe, expect, it } from "vitest";
import {
  buildShuffledShieldChoices,
  SANDBOX_CONTRACT_SAMPLES,
  SCAN_PHASE_STEPS,
  VERDICT_COPY,
  VERIFIED_NAPAS_BANKS,
} from "@/lib/microcopy";
import {
  formatDaysToVietnamese,
  formatVnd,
  vndToVietnameseWords,
} from "@/lib/vnd-words";

describe("vnd-words (EC-UX26)", () => {
  it("đọc số tiền VND thành chữ tiếng Việt chính xác", () => {
    expect(vndToVietnameseWords(0)).toBe("Không đồng");
    expect(vndToVietnameseWords(350_000)).toBe("Ba trăm năm mươi nghìn đồng");
    expect(vndToVietnameseWords(8_500_000)).toBe("Tám triệu năm trăm nghìn đồng");
    expect(vndToVietnameseWords(10_000_000)).toBe("Mười triệu đồng");
    expect(vndToVietnameseWords(1_205_000)).toBe("Một triệu hai trăm lẻ năm nghìn đồng");
    expect(vndToVietnameseWords(1_000_000_000)).toBe("Một tỷ đồng");
  });

  it("định dạng tiền tệ và ngày vay dễ đọc", () => {
    expect(formatVnd(10_000_000)).toContain("10.000.000");
    expect(formatVnd(null)).toBe("—");
    expect(formatDaysToVietnamese(7)).toBe("7 ngày (1 tuần)");
    expect(formatDaysToVietnamese(30)).toBe("30 ngày (1 tháng)");
    expect(formatDaysToVietnamese(45)).toBe("45 ngày");
  });
});

describe("microcopy (File 5 v4.0 — 0% thuật ngữ kỹ thuật trên B2C)", () => {
  it("bao phủ đủ 9 phán quyết và không lọt từ kỹ thuật lên UI người vay", () => {
    const forbiddenJargon = ["SSE", "APR_VN_365", "XIRR", "TLV", "HSM", "JWT"];
    const entries = Object.values(VERDICT_COPY);
    expect(entries).toHaveLength(9);

    for (const item of entries) {
      const combined = `${item.badgeLabel} ${item.plainTitle} ${item.plainAdvice} ${item.primaryActionLabel}`;
      for (const jargon of forbiddenJargon) {
        expect(combined).not.toContain(jargon);
      }
    }
    expect(SCAN_PHASE_STEPS).toHaveLength(5);
  });

  it("chứa đủ 18 ngân hàng NAPAS đã kiểm chứng và 4 ảnh mẫu benchmark", () => {
    expect(VERIFIED_NAPAS_BANKS).toHaveLength(18);
    for (const bank of VERIFIED_NAPAS_BANKS) {
      expect(bank.bin).toMatch(/^9704\d{2}$/);
      expect(bank.hotline.length).toBeGreaterThanOrEqual(8);
    }
    expect(SANDBOX_CONTRACT_SAMPLES).toHaveLength(4);
  });

  it("trộn 3 nút hỏi Trạm 3 tất định theo phiên và giữ đủ choice_id của backend", () => {
    const a1 = buildShuffledShieldChoices("session-alpha");
    const a2 = buildShuffledShieldChoices("session-alpha");
    expect(a1.map((c) => c.choice_id)).toEqual(a2.map((c) => c.choice_id));
    expect(new Set(a1.map((c) => c.choice_id))).toEqual(
      new Set(["ch_reversal", "ch_verify", "ch_personal"])
    );
  });
});

/**
 * T06a / B1 — backend đã trả apr_vn_365 theo %/năm (hàm pct() ×100). Web không được nhân thêm.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { aprBarTone } from "@/components/craft/comparison-bars";
import { aprPercentFromVerdict, formatAprPercent } from "../apr-format";

describe("formatAprPercent (B1)", () => {
  it("B1: 14.115 (%/năm) hiển thị '14,1%', không ×100", () => {
    expect(formatAprPercent(14.115)).toBe("14,1%");
  });
  it("B1: 1724.7 hiển thị '1.724,7%'", () => {
    expect(formatAprPercent(1724.7)).toBe("1.724,7%");
  });
  it("B1: null -> chuỗi rỗng để nhánh gọi xử lý 'cần thêm số'", () => {
    expect(formatAprPercent(null)).toBe("");
  });
});

describe("aprPercentFromVerdict (B1)", () => {
  it("B1: giữ nguyên đơn vị %/năm, làm tròn 1 chữ số", () => {
    expect(
      aprPercentFromVerdict({ apr_vn_365: 14.115, kernel_signal: null, verdict_code: "V_GREEN_TRANSPARENT" })
    ).toBe(14.1);
  });
  it("B1: null khi backend không trả APR", () => {
    expect(
      aprPercentFromVerdict({ apr_vn_365: null, kernel_signal: null, verdict_code: "V_AMBER_INCOMPLETE_DOC" })
    ).toBeNull();
  });
  it("B1: INFINITE_APR_ADVANCE_FEE_SCAM -> nhánh lãi vô cực (null)", () => {
    expect(
      aprPercentFromVerdict({
        apr_vn_365: null,
        kernel_signal: "INFINITE_APR_ADVANCE_FEE_SCAM",
        verdict_code: "V_RED_ADVANCE_FEE",
      })
    ).toBeNull();
  });
});

describe("aprBarTone (B1)", () => {
  it("B1: 14,1% < 20% là tone an toàn, không đỏ", () => {
    expect(aprBarTone(14.1, false)).toBe("safe");
  });
  it("B1: 20% < apr < 100% cảnh báo; >= 100% hoặc thu phí trước là nguy hiểm", () => {
    expect(aprBarTone(55, false)).toBe("caution");
    expect(aprBarTone(100, false)).toBe("danger");
    expect(aprBarTone(0, true)).toBe("danger");
  });
});

describe("B1: không còn nhân 100 lần hai trên field pct", () => {
  it("không file nguồn nào nhân apr_* / ear_xirr với 100", () => {
    const root = path.resolve(__dirname, "../../..");
    const files = [
      "features/audit/verdict-receipt-card.tsx",
      "features/audit/audit-workbench.tsx",
      "features/audit/apr-format.ts",
      "components/craft/comparison-bars.tsx",
      "hooks/useSseContractAudit.ts",
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.join(root, f), "utf8");
      expect(src, f).not.toMatch(/(apr_vn_365|apr_min_bound|apr_max_bound|ear_xirr)[^\n]*\*\s*100/);
    }
  });
});

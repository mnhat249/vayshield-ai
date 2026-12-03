/**
 * T06a / B2 — projectRolloverSpiral phải khớp backend `app.finance.livelihood.rollover_spiral`
 * (chế độ PAY_FEE, mốc 30/60/90) đúng từng đồng.
 *
 * Fixture ghi cứng từ lần chạy backend thật:
 *   cd backend && uv run python -c "from app.finance.livelihood import rollover_spiral; ..."
 *   rollover_spiral(principal, fee, period_days) với principal = gốc ghi hợp đồng (thiếu thì tiền thực nhận),
 *   fee = tổng phải trả - principal. Khoản khấu trừ đầu kỳ KHÔNG cộng lặp vào phí mỗi lần gia hạn
 *   (review T06a: ghi 10tr, nhận 8,5tr, trả 11tr/30 ngày từng hiện 12,5tr ở mốc 30 ngày).
 */
import { describe, expect, it } from "vitest";
import { projectRolloverSpiral } from "../rollover";

interface Fixture {
  name: string;
  input: {
    principalVnd: number;
    netDisbursedVnd: number;
    totalRepaymentVnd: number;
    tenureDays: number;
  };
  // [horizon, extensions, cumulativeFees, outstandingPrincipal, totalBurden]
  expected: [number, number, number, number, number][];
}

const FIXTURES: Fixture[] = [
  {
    name: "S2-EC15: 1,8tr phí / 10tr / 7 ngày",
    input: {
      principalVnd: 10_000_000,
      netDisbursedVnd: 10_000_000,
      totalRepaymentVnd: 11_800_000,
      tenureDays: 7,
    },
    expected: [
      [30, 5, 9_000_000, 10_000_000, 19_000_000],
      [60, 9, 16_200_000, 10_000_000, 26_200_000],
      [90, 13, 23_400_000, 10_000_000, 33_400_000],
    ],
  },
  {
    name: "5tr, kỳ 30 ngày, phí 500k",
    input: {
      principalVnd: 5_000_000,
      netDisbursedVnd: 5_000_000,
      totalRepaymentVnd: 5_500_000,
      tenureDays: 30,
    },
    expected: [
      [30, 1, 500_000, 5_000_000, 5_500_000],
      [60, 2, 1_000_000, 5_000_000, 6_000_000],
      [90, 3, 1_500_000, 5_000_000, 6_500_000],
    ],
  },
  {
    name: "Ghi 10tr, nhận 8,5tr, trả 11tr / 30 ngày (khấu trừ đầu kỳ không cộng lặp)",
    input: {
      principalVnd: 10_000_000,
      netDisbursedVnd: 8_500_000,
      totalRepaymentVnd: 11_000_000,
      tenureDays: 30,
    },
    expected: [
      [30, 1, 1_000_000, 10_000_000, 11_000_000],
      [60, 2, 2_000_000, 10_000_000, 12_000_000],
      [90, 3, 3_000_000, 10_000_000, 13_000_000],
    ],
  },
  {
    name: "Ghi 10tr, nhận 7,7tr, trả 11tr / 23 ngày (làm tròn lên số lần gia hạn)",
    input: {
      principalVnd: 10_000_000,
      netDisbursedVnd: 7_700_000,
      totalRepaymentVnd: 11_000_000,
      tenureDays: 23,
    },
    expected: [
      [30, 2, 2_000_000, 10_000_000, 12_000_000],
      [60, 3, 3_000_000, 10_000_000, 13_000_000],
      [90, 4, 4_000_000, 10_000_000, 14_000_000],
    ],
  },
];

describe("projectRolloverSpiral (B2)", () => {
  for (const fx of FIXTURES) {
    it(`B2 parity backend, sai số 0 đồng: ${fx.name}`, () => {
      const out = projectRolloverSpiral(fx.input);
      expect(out).not.toBeNull();
      const got = out!.projections.map((p) => [
        p.horizonDays,
        p.extensions,
        p.cumulativeFeesVnd,
        p.outstandingPrincipalVnd,
        p.totalBurdenVnd,
      ]);
      expect(got).toEqual(fx.expected);
      for (const p of out!.projections) expect(Number.isInteger(p.totalBurdenVnd)).toBe(true);
    });
  }

  it("B2: thiếu tổng phải trả hoặc số ngày thì không dự phóng (không bịa số)", () => {
    const base = { principalVnd: 10_000_000, netDisbursedVnd: 8_000_000 };
    expect(projectRolloverSpiral({ ...base, totalRepaymentVnd: null, tenureDays: 30 })).toBeNull();
    expect(projectRolloverSpiral({ ...base, totalRepaymentVnd: 11_000_000, tenureDays: null })).toBeNull();
    expect(projectRolloverSpiral({ ...base, totalRepaymentVnd: 11_000_000, tenureDays: 0 })).toBeNull();
    expect(
      projectRolloverSpiral({
        principalVnd: null,
        netDisbursedVnd: null,
        totalRepaymentVnd: 1,
        tenureDays: 1,
      })
    ).toBeNull();
  });

  it("B2: không tốn phí gia hạn (trả không vượt tiền nhận) thì không dự phóng", () => {
    expect(
      projectRolloverSpiral({
        principalVnd: 10_000_000,
        netDisbursedVnd: 10_000_000,
        totalRepaymentVnd: 10_000_000,
        tenureDays: 30,
      })
    ).toBeNull();
  });

  it("B2 bất biến: mốc = đúng số ngày vay ⇒ tổng gánh nợ = tổng phải trả trên thẻ", () => {
    const cases = [
      { principalVnd: 10_000_000, netDisbursedVnd: 8_500_000, totalRepaymentVnd: 11_000_000 },
      { principalVnd: 21_000_000, netDisbursedVnd: 18_900_000, totalRepaymentVnd: 21_540_000 },
      { principalVnd: null, netDisbursedVnd: 4_000_000, totalRepaymentVnd: 4_600_000 },
      { principalVnd: 3_000_000, netDisbursedVnd: 3_000_000, totalRepaymentVnd: 3_900_000 },
    ];
    for (const tenureDays of [30, 60, 90]) {
      for (const c of cases) {
        const out = projectRolloverSpiral({ ...c, tenureDays });
        expect(out).not.toBeNull();
        const atTenure = out!.projections.find((p) => p.horizonDays === tenureDays);
        expect(atTenure?.extensions).toBe(1);
        expect(atTenure?.totalBurdenVnd).toBe(c.totalRepaymentVnd);
      }
    }
  });

  it("B2: thiếu gốc ghi hợp đồng thì lấy tiền thực nhận làm gốc", () => {
    const out = projectRolloverSpiral({
      principalVnd: null,
      netDisbursedVnd: 4_000_000,
      totalRepaymentVnd: 4_600_000,
      tenureDays: 30,
    });
    expect(out?.extensionFeeVnd).toBe(600_000);
    expect(out?.projections[0]?.outstandingPrincipalVnd).toBe(4_000_000);
  });

  it("B2: chỉ có khấu trừ đầu kỳ (trả đúng gốc ghi) thì không bịa phí gia hạn", () => {
    expect(
      projectRolloverSpiral({
        principalVnd: 3_000_000,
        netDisbursedVnd: 2_850_000,
        totalRepaymentVnd: 3_000_000,
        tenureDays: 14,
      })
    ).toBeNull();
  });
});

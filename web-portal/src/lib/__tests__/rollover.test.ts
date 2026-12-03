/**
 * T06a / B2 — projectRolloverSpiral phải khớp backend `app.finance.livelihood.rollover_spiral`
 * (chế độ PAY_FEE, mốc 30/60/90) đúng từng đồng.
 *
 * Fixture ghi cứng từ lần chạy backend thật:
 *   cd backend && uv run python -c "from app.finance.livelihood import rollover_spiral; ..."
 *   rollover_spiral(principal, fee, period_days) với fee = tổng phải trả - tiền thực nhận.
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
    name: "3tr bị trừ 150k đầu kỳ, trả 3tr / 14 ngày",
    input: {
      principalVnd: 3_000_000,
      netDisbursedVnd: 2_850_000,
      totalRepaymentVnd: 3_000_000,
      tenureDays: 14,
    },
    expected: [
      [30, 3, 450_000, 3_000_000, 3_450_000],
      [60, 5, 750_000, 3_000_000, 3_750_000],
      [90, 7, 1_050_000, 3_000_000, 4_050_000],
    ],
  },
  {
    name: "10tr nhận 7,7tr, trả 10tr / 23 ngày (làm tròn lên số lần gia hạn)",
    input: {
      principalVnd: 10_000_000,
      netDisbursedVnd: 7_700_000,
      totalRepaymentVnd: 10_000_000,
      tenureDays: 23,
    },
    expected: [
      [30, 2, 4_600_000, 10_000_000, 14_600_000],
      [60, 3, 6_900_000, 10_000_000, 16_900_000],
      [90, 4, 9_200_000, 10_000_000, 19_200_000],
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
});

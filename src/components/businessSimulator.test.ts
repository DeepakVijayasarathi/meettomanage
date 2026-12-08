import { describe, expect, it } from "vitest";
import { simulateBusiness } from "./businessSimulator";

describe("simulateBusiness", () => {
  it("combines enrollment, pricing, recovery and cost assumptions transparently", () => {
    const result = simulateBusiness(
      { projectedRevenue: 100_000, projectedContribution: 60_000, peopleCost: 40_000, overdueRevenue: 20_000, activeEnrollments: 100 },
      { extraEnrollments: 10, averageMonthlyFee: 1_000, feeRecoveryPercent: 50, priceChangePercent: 10, extraPeopleCost: 5_000 },
    );
    expect(result.pricingImpact).toBe(10_000);
    expect(result.enrollmentRevenue).toBe(11_000);
    expect(result.recoveredFees).toBe(10_000);
    expect(result.scenarioContribution).toBe(86_000);
    expect(result.contributionChange).toBe(26_000);
  });

  it("clamps invalid recovery percentages and negative costs", () => {
    const result = simulateBusiness(
      { projectedRevenue: 1_000, projectedContribution: 600, peopleCost: 400, overdueRevenue: 500, activeEnrollments: 1 },
      { extraEnrollments: -2, averageMonthlyFee: -1, feeRecoveryPercent: 150, priceChangePercent: 0, extraPeopleCost: -5 },
    );
    expect(result.recoveredFees).toBe(500);
    expect(result.scenarioRevenue).toBe(1_500);
    expect(result.scenarioPeopleCost).toBe(400);
  });
});

export interface BusinessBaseline {
  projectedRevenue: number;
  projectedContribution: number;
  peopleCost: number;
  overdueRevenue: number;
  activeEnrollments: number;
}

export interface BusinessScenario {
  extraEnrollments: number;
  averageMonthlyFee: number;
  feeRecoveryPercent: number;
  priceChangePercent: number;
  extraPeopleCost: number;
}

export interface BusinessSimulation {
  baselineContribution: number;
  enrollmentRevenue: number;
  pricingImpact: number;
  recoveredFees: number;
  scenarioRevenue: number;
  scenarioPeopleCost: number;
  scenarioContribution: number;
  contributionChange: number;
  scenarioMarginPercent: number | null;
}

const finiteNonNegative = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
const bounded = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : 0));

export function simulateBusiness(baseline: BusinessBaseline, scenario: BusinessScenario): BusinessSimulation {
  const projectedRevenue = finiteNonNegative(baseline.projectedRevenue);
  const peopleCost = finiteNonNegative(baseline.peopleCost);
  const averageFee = finiteNonNegative(scenario.averageMonthlyFee);
  const extraEnrollments = Math.round(finiteNonNegative(scenario.extraEnrollments));
  const priceChange = bounded(scenario.priceChangePercent, -100, 500) / 100;
  const recovery = bounded(scenario.feeRecoveryPercent, 0, 100) / 100;
  const pricingImpact = projectedRevenue * priceChange;
  const enrollmentRevenue = extraEnrollments * averageFee * (1 + priceChange);
  const recoveredFees = finiteNonNegative(baseline.overdueRevenue) * recovery;
  const scenarioRevenue = Math.max(0, projectedRevenue + pricingImpact + enrollmentRevenue + recoveredFees);
  const scenarioPeopleCost = peopleCost + finiteNonNegative(scenario.extraPeopleCost);
  const baselineContribution = Number.isFinite(baseline.projectedContribution) ? baseline.projectedContribution : projectedRevenue - peopleCost;
  const scenarioContribution = baselineContribution + pricingImpact + enrollmentRevenue + recoveredFees - finiteNonNegative(scenario.extraPeopleCost);
  return {
    baselineContribution,
    enrollmentRevenue,
    pricingImpact,
    recoveredFees,
    scenarioRevenue,
    scenarioPeopleCost,
    scenarioContribution,
    contributionChange: scenarioContribution - baselineContribution,
    scenarioMarginPercent: scenarioRevenue > 0 ? (scenarioContribution / scenarioRevenue) * 100 : null,
  };
}

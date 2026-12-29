import { describe, it, expect } from 'vitest';
import type {
  SavingsGoalPlanMonth,
  SavingsPlanSimulatedMonth,
  SavingsPlanSimulationResult,
} from 'pulpe-shared';
import { createMockPlanMonth } from '@app/testing/mock-factories';
import type { ChartDataset } from 'chart.js';
import type { ChartThemeColors } from '@core/chart/chart-theme';
import {
  buildGoalProjectionChartData,
  buildGoalProjectionChartOptions,
} from './goal-projection-chart.config';
import { findCurrentPeriodIndex } from './goal-projection-chart.plugin';

const theme: ChartThemeColors = {
  income: 'rgb(76, 175, 80)',
  expense: 'rgb(244, 67, 54)',
  savings: 'rgb(33, 150, 243)',
  negative: 'rgb(255, 87, 34)',
  tickColor: 'rgb(102, 102, 102)',
  gridColor: 'rgba(102, 102, 102, 0.08)',
  tooltipBg: 'rgba(0, 0, 0, 0.9)',
};

const labels = {
  target: 'Cible',
  confirmed: 'Épargné',
  projection: 'Projection planifiée',
};

/** A month gone by that went as planned. */
const makeMonth = (overrides: Partial<SavingsGoalPlanMonth> = {}) =>
  createMockPlanMonth({
    month: 1,
    state: 'past',
    isLocked: true,
    plannedAmount: 100,
    confirmedAmount: 100,
    confirmedCumulative: 100,
    lines: [],
    ...overrides,
  });

const months: SavingsGoalPlanMonth[] = [
  makeMonth({
    month: 1,
    state: 'past',
    plannedCumulative: 100,
    confirmedCumulative: 100,
    projectedCumulative: 100,
  }),
  makeMonth({
    month: 2,
    state: 'current',
    isLocked: false,
    confirmedAmount: 20,
    plannedCumulative: 200,
    confirmedCumulative: 180,
    projectedCumulative: 260,
  }),
  makeMonth({
    month: 3,
    state: 'future',
    isLocked: false,
    confirmedAmount: 0,
    plannedCumulative: 300,
    confirmedCumulative: 180,
    projectedCumulative: 360,
  }),
];

/**
 * A 200 withdrawal announced on the third month: the server subtracts it inside
 * `projectedCumulative` (280 → 280 → 80 → 180), and that is where the curve has
 * to dip.
 */
const monthsWithWithdrawal: SavingsGoalPlanMonth[] = [
  makeMonth({
    month: 1,
    confirmedCumulative: 180,
    projectedCumulative: 280,
  }),
  makeMonth({
    month: 2,
    state: 'current',
    isLocked: false,
    confirmedAmount: 20,
    confirmedCumulative: 180,
    projectedCumulative: 280,
  }),
  makeMonth({
    month: 3,
    state: 'future',
    isLocked: false,
    confirmedAmount: 0,
    confirmedCumulative: 180,
    plannedWithdrawalAmount: 200,
    remainingPlannedWithdrawalAmount: 200,
    projectedCumulative: 80,
  }),
  makeMonth({
    month: 4,
    state: 'future',
    isLocked: false,
    confirmedAmount: 0,
    confirmedCumulative: 180,
    projectedCumulative: 180,
  }),
];

describe('buildGoalProjectionChartData', () => {
  it('builds cible, épargné et projection planifiée in read mode', () => {
    const data = buildGoalProjectionChartData({
      months,
      draft: null,
      targetAmount: 300,
      confirmed: 180,
      projected: 360,
      theme,
      locale: 'fr-CH',
      labels,
    });
    expect(data.datasets.map((d) => d.label)).toEqual([
      'Cible',
      'Épargné',
      'Projection planifiée',
    ]);
    const [target, confirmed, projection] = data.datasets as ChartDataset<
      'line',
      (number | null)[]
    >[];
    expect(target.borderDash).toBeUndefined();
    expect(target.borderColor).toBe(theme.tickColor);
    expect(confirmed.pointRadius).toEqual([0, 3, 0]);
    expect(confirmed.borderColor).toBe(theme.savings);
    expect(projection.borderDash).toEqual([4, 4]);
    expect(projection.borderColor).toBe('rgba(33, 150, 243, 0.55)');
    expect(projection.pointRadius).toEqual([0, 0, 3]);
  });

  it('keeps the savings series and omits only the target without a target amount', () => {
    const data = buildGoalProjectionChartData({
      months,
      draft: null,
      targetAmount: null,
      confirmed: 180,
      projected: 360,
      theme,
      locale: 'fr-CH',
      labels,
    });

    expect(data.datasets.map((dataset) => dataset.label)).toEqual([
      'Épargné',
      'Projection planifiée',
    ]);
  });

  it('nulls the pointé series after the current month', () => {
    const data = buildGoalProjectionChartData({
      months,
      draft: null,
      targetAmount: 300,
      confirmed: 180,
      projected: 360,
      theme,
      locale: 'fr-CH',
      labels,
    });
    const confirmed = data.datasets.find((d) => d.label === 'Épargné');
    // Index 2 is the future month → reality must stop (null), not extend.
    expect(confirmed?.data).toEqual([100, 180, null]);
  });

  it('closes the plan on projected when the current month is the last one', () => {
    const data = buildGoalProjectionChartData({
      months: months.slice(0, 2),
      draft: null,
      targetAmount: 300,
      confirmed: 180,
      projected: 260,
      theme,
      locale: 'fr-CH',
      labels,
    });

    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 260]);
  });

  it('anchors the planned projection on confirmed and ends on projected', () => {
    const data = buildGoalProjectionChartData({
      months,
      draft: null,
      targetAmount: 300,
      confirmed: 180,
      projected: 360,
      theme,
      locale: 'fr-CH',
      labels,
    });
    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 180, 360]);
  });

  it('digs the planned projection into the month that announces a retrait', () => {
    const data = buildGoalProjectionChartData({
      months: monthsWithWithdrawal,
      draft: null,
      targetAmount: 300,
      confirmed: 180,
      projected: 180,
      theme,
      locale: 'fr-CH',
      labels,
    });

    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 180, 80, 180]);
  });

  it('closes a targetless curve on the net balance, not the gross plan', () => {
    // With no target amount and no deadline the server stops computing
    // `projected`, so the page falls back on `plannedProjection`, which ignores
    // withdrawals by design. Handing it over as the endpoint made the curve
    // climb back on the last month with no money moving: 380 gross, 180 net.
    const data = buildGoalProjectionChartData({
      months: monthsWithWithdrawal,
      draft: null,
      targetAmount: null,
      confirmed: 180,
      projected: 380,
      theme,
      locale: 'fr-CH',
      labels,
    });

    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 180, 80, 180]);
  });

  it('follows the sandbox as the planned projection in simulation mode', () => {
    const draft: SavingsPlanSimulationResult = {
      months: months.map(
        (month, index): SavingsPlanSimulatedMonth => ({
          ...month,
          simulatedAmount: [100, 100, 160][index],
          simulatedCumulative: [160, 260, 420][index],
          isAdjusted: index === 2,
        }),
      ),
      simulatedFinal: 420,
      gapToTarget: -120,
      isTargetMet: true,
      attainedPeriod: { month: 3, year: 2026 },
    };
    const data = buildGoalProjectionChartData({
      months,
      draft,
      targetAmount: 300,
      confirmed: 180,
      projected: 420,
      theme,
      locale: 'fr-CH',
      labels,
    });
    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 180, 420]);
  });

  it('follows the sandbox down through a retrait too', () => {
    // Same contract on the simulation side: `simulatedCumulative` already nets
    // the withdrawals out, and it is the figure each editable row prints — the
    // curve must not derive a second one.
    const fourMonths: SavingsGoalPlanMonth[] = [
      ...months,
      makeMonth({
        month: 4,
        state: 'future',
        isLocked: false,
        confirmedAmount: 0,
      }),
    ];
    const draft: SavingsPlanSimulationResult = {
      months: fourMonths.map(
        (month, index): SavingsPlanSimulatedMonth => ({
          ...month,
          simulatedAmount: [100, 100, -100, 100][index],
          simulatedCumulative: [180, 280, 180, 280][index],
          isAdjusted: false,
        }),
      ),
      simulatedFinal: 280,
      gapToTarget: 20,
      isTargetMet: false,
      attainedPeriod: null,
    };

    const data = buildGoalProjectionChartData({
      months: fourMonths,
      draft,
      targetAmount: 300,
      confirmed: 180,
      projected: 280,
      theme,
      locale: 'fr-CH',
      labels,
    });

    const projection = data.datasets.find(
      (d) => d.label === 'Projection planifiée',
    );
    expect(projection?.data).toEqual([null, 180, 180, 280]);
  });
});

describe('buildGoalProjectionChartOptions', () => {
  it('keeps the timeline sparse and hides the vertical accounting axis', () => {
    const options = buildGoalProjectionChartOptions({
      theme,
      amountsHidden: false,
      currency: 'CHF',
    });

    expect(options?.scales?.['x']?.grid?.display).toBe(false);
    expect(options?.scales?.['y']?.display).toBe(false);
    expect(options?.elements?.line?.cubicInterpolationMode).toBe('monotone');
    expect(options?.plugins?.legend?.display).toBe(false);
  });
});

describe('findCurrentPeriodIndex', () => {
  it('returns only a real current period', () => {
    expect(findCurrentPeriodIndex(months)).toBe(1);
    expect(
      findCurrentPeriodIndex(
        months.map((month) => ({ ...month, state: 'past' })),
      ),
    ).toBe(-1);
  });
});

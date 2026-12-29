import type { ChartConfiguration } from 'chart.js';
import type {
  SavingsGoalPlanMonth,
  SavingsPlanSimulationResult,
} from 'pulpe-shared';
import {
  type ChartThemeColors,
  colorWithAlpha,
  formatShortMonth,
  moneyChartOptions,
  type MoneyChartStyle,
} from '@core/chart/chart-theme';

export interface GoalProjectionChartLabels {
  target: string;
  confirmed: string;
  projection: string;
}

export interface GoalProjectionChartInput {
  months: readonly SavingsGoalPlanMonth[];
  /** Non-null in simulation mode: the plan line follows the sandbox trajectory. */
  draft: SavingsPlanSimulationResult | null;
  targetAmount: number | null;
  confirmed: number;
  projected: number;
  theme: ChartThemeColors | null;
  locale: string;
  labels: GoalProjectionChartLabels;
}

export function buildGoalProjectionChartOptions(
  style: MoneyChartStyle,
): ChartConfiguration['options'] {
  const options = moneyChartOptions({ ...style, hasLargeTooltip: true });
  return {
    ...options,
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 8, right: 16, left: 4 } },
    elements: {
      line: { cubicInterpolationMode: 'monotone', borderWidth: 2 },
      point: { radius: 0, hoverRadius: 4 },
    },
    plugins: { ...options.plugins, legend: { display: false } },
    scales: {
      x: {
        border: { display: false },
        grid: { display: false, drawTicks: false },
        ticks: {
          ...options.scales.x.ticks,
          maxRotation: 0,
          autoSkipPadding: 12,
          padding: 8,
        },
      },
      y: { display: false },
    },
  };
}

function currentMonthIndex(months: readonly SavingsGoalPlanMonth[]): number {
  const index = months.findIndex((month) => month.state === 'current');
  if (index >= 0) return index;
  // No live current row (goal fully in the past): last locked row anchors the
  // confirmed/projection split.
  let lastLocked = -1;
  months.forEach((month, i) => {
    if (month.isLocked) lastLocked = i;
  });
  return lastLocked;
}

/**
 * `balances` are the end-of-month ones, withdrawals already subtracted, so the
 * line dips on the month of a withdrawal. `projected` only closes a plan whose
 * current month is the last one: without a target amount or a deadline it
 * ignores withdrawals, and a net line must not end on it.
 */
function buildPlannedProjection(
  balances: readonly number[],
  currentIndex: number,
  confirmed: number,
  projected: number,
): (number | null)[] {
  return balances.map((balance, index) => {
    if (currentIndex < 0 || index < currentIndex) return null;
    if (index > currentIndex) return balance;
    return index === balances.length - 1 ? projected : confirmed;
  });
}

function terminalPointRadii(data: readonly (number | null)[]): number[] {
  let lastValueIndex = -1;
  data.forEach((value, index) => {
    if (value !== null) lastValueIndex = index;
  });
  return data.map((_, index) => (index === lastValueIndex ? 3 : 0));
}

/**
 * Three balance series over the anchor → target axis: a neutral target line,
 * savings green for confirmed reality, and a fainter green for the planned
 * projection (a goal page stays in the savings hue, never amber or blue).
 * Simulation replaces the projection with the sandbox trajectory.
 */
export function buildGoalProjectionChartData(
  input: GoalProjectionChartInput,
): ChartConfiguration['data'] {
  const {
    months,
    draft,
    targetAmount,
    confirmed,
    projected,
    theme,
    locale,
    labels,
  } = input;

  if (!theme) {
    return { datasets: [], labels: [] };
  }

  const currentIndex = currentMonthIndex(months);
  const projectionData = buildPlannedProjection(
    draft
      ? draft.months.map((month) => month.simulatedCumulative)
      : months.map((month) => month.projectedCumulative),
    currentIndex,
    confirmed,
    projected,
  );

  // Reality stops at the current month — a null tail keeps the line from
  // implying pointé data exists in the future.
  const confirmedData = months.map((month, index) =>
    index < currentIndex
      ? month.confirmedCumulative
      : index === currentIndex
        ? confirmed
        : null,
  );

  const projectionColor = colorWithAlpha(theme.savings, 0.55);

  const datasets: ChartConfiguration['data']['datasets'] = [
    {
      data: confirmedData,
      label: labels.confirmed,
      borderColor: theme.savings,
      backgroundColor: colorWithAlpha(theme.savings, 0.12),
      pointBackgroundColor: theme.savings,
      pointBorderColor: theme.savings,
      pointBorderWidth: 2,
      pointRadius: terminalPointRadii(confirmedData),
      spanGaps: false,
      fill: 'origin',
    } as ChartConfiguration['data']['datasets'][number],
    {
      data: projectionData,
      label: labels.projection,
      borderColor: projectionColor,
      borderDash: [4, 4],
      backgroundColor: 'transparent',
      pointBackgroundColor: projectionColor,
      pointBorderColor: projectionColor,
      pointBorderWidth: 2,
      pointRadius: terminalPointRadii(projectionData),
      fill: false,
    } as ChartConfiguration['data']['datasets'][number],
  ];

  if (targetAmount != null) {
    datasets.unshift({
      data: months.map(() => targetAmount),
      label: labels.target,
      borderColor: theme.tickColor,
      borderWidth: 1.5,
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false,
    } as ChartConfiguration['data']['datasets'][number]);
  }

  return {
    // Two-line `[mois, année]` at each January and on the first point so a
    // multi-year trajectory (or one straddling a year boundary) stays readable;
    // plain month elsewhere to avoid repeating the year on every tick.
    labels: months.map((month, index) =>
      index === 0 || month.month === 1
        ? [formatShortMonth(month.month, locale), String(month.year)]
        : formatShortMonth(month.month, locale),
    ),
    datasets,
  };
}

import type { ChartConfiguration } from 'chart.js';
import type {
  SavingsGoalPlanMonth,
  SavingsPlanSimulationResult,
  SupportedCurrency,
} from 'pulpe-shared';
import {
  type ChartThemeColors,
  colorWithAlpha,
  formatShortMonth,
  formatCurrency,
  CHART_FONT_FAMILY,
} from '@core/chart/chart-theme';

export const MASKED_VALUE = '•••••';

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
  theme: ChartThemeColors | null,
  amountsHidden = false,
  currency: SupportedCurrency = 'CHF',
  reducedMotion = false,
): ChartConfiguration['options'] {
  const tickColor = theme?.tickColor || undefined;
  const tooltipBg = theme?.tooltipBg || undefined;

  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: reducedMotion ? false : undefined,
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 8, right: 16, left: 4 } },
    elements: {
      line: { cubicInterpolationMode: 'monotone', borderWidth: 2 },
      point: { radius: 0, hoverRadius: 4 },
    },
    plugins: {
      legend: {
        display: false,
        position: 'top',
        align: 'end',
        labels: {
          usePointStyle: true,
          boxWidth: 8,
          boxHeight: 8,
          font: { family: CHART_FONT_FAMILY },
          color: tickColor,
        },
      },
      tooltip: {
        backgroundColor: tooltipBg,
        padding: 12,
        titleFont: { size: 14, family: CHART_FONT_FAMILY },
        bodyFont: { size: 14, family: CHART_FONT_FAMILY, weight: 'bold' },
        displayColors: true,
        callbacks: {
          label: function (context: {
            dataset: { label?: string };
            parsed: { y: number | null };
          }) {
            let label = context.dataset.label || '';
            if (label) label += ': ';
            if (context.parsed.y !== null) {
              label += amountsHidden
                ? MASKED_VALUE
                : formatCurrency(context.parsed.y, currency);
            }
            return label;
          },
        },
      },
    },
    scales: {
      x: {
        border: { display: false },
        grid: { display: false, drawTicks: false },
        ticks: {
          font: { family: CHART_FONT_FAMILY, size: 11 },
          color: tickColor,
          maxRotation: 0,
          autoSkipPadding: 12,
          padding: 8,
        },
      },
      y: {
        display: false,
        grid: { display: false },
      },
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

function buildPlannedProjection(
  months: readonly SavingsGoalPlanMonth[],
  currentIndex: number,
  confirmed: number,
  projected: number,
  /**
   * The authoritative end-of-month balance, one per month: `projectedCumulative`
   * (server) in read mode, `simulatedCumulative` (calculator) in simulation.
   * Both already subtract real and announced withdrawals — which the fallback
   * running sum, adding contributions only, cannot see: a month carrying a
   * withdrawal kept climbing, and only the last point, rewritten below, came
   * back down.
   */
  cumulatives?: readonly (number | undefined)[],
): (number | null)[] {
  const data: (number | null)[] = months.map(() => null);
  if (currentIndex < 0) return data;

  const lastIndex = months.length - 1;
  if (currentIndex === lastIndex) {
    data[currentIndex] = projected;
    return data;
  }

  data[currentIndex] = confirmed;
  let cumulative = confirmed;
  for (let index = currentIndex; index <= lastIndex; index++) {
    const month = months[index];
    cumulative += Math.max(0, month.plannedAmount - month.confirmedAmount);
    if (index > currentIndex) data[index] = cumulatives?.[index] ?? cumulative;
  }
  // The endpoint stays in the same net family as every other point: the net
  // balance wins whenever there is one. `projected` collapses to
  // `plannedProjection` on a goal with no target amount or no deadline, and
  // that figure ignores withdrawals by design — closing a net curve with it
  // made the line dip on the withdrawal month then climb back on the last one
  // with no money moving. It now only closes a legacy curve, which carries no
  // net balance; there the server still owns the endpoint and absorbs float
  // rounding.
  data[lastIndex] = cumulatives?.[lastIndex] ?? projected;
  return data;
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

  if (months.length === 0 || !theme) {
    return { datasets: [], labels: [] };
  }

  const currentIndex = currentMonthIndex(months);
  const projectionData = draft
    ? buildPlannedProjection(
        months,
        currentIndex,
        confirmed,
        draft.simulatedFinal,
        draft.months.map((month) => month.simulatedCumulative),
      )
    : buildPlannedProjection(
        months,
        currentIndex,
        confirmed,
        projected,
        months.map((month) => month.projectedCumulative),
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

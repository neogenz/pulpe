import type { Chart, ChartConfiguration } from 'chart.js';
import type { UpcomingMonthForecast } from '../services/dashboard-state';
import {
  type ChartThemeColors,
  colorWithAlpha,
  formatShortMonth,
  moneyChartOptions,
  type MoneyChartStyle,
} from '@core/chart/chart-theme';

export function buildProjectionChartOptions(
  style: MoneyChartStyle,
): ChartConfiguration['options'] {
  return {
    ...moneyChartOptions({ ...style, hasLargeTooltip: true }),
    elements: {
      line: { tension: 0.4, borderWidth: 3 },
      point: { radius: 4, hoverRadius: 6 },
    },
  };
}

export function buildProjectionChartData(
  forecasts: UpcomingMonthForecast[],
  theme: ChartThemeColors | null,
  locale: string,
  labels: { available: string; cumulatedSavings: string },
): ChartConfiguration['data'] {
  const withBudget = forecasts.filter((f) => f.hasBudget);

  if (withBudget.length === 0 || !theme) {
    return { datasets: [], labels: [] };
  }

  const balanceData = withBudget.map(
    (f) => (f.income || 0) - (f.expenses || 0),
  );

  let cumulativeSavings = 0;
  const savingsData: number[] = [];
  const hasSavings = withBudget.some((f) => (f.savings || 0) > 0);
  for (const f of withBudget) {
    cumulativeSavings += f.savings || 0;
    savingsData.push(cumulativeSavings);
  }

  // Neutral on purpose: blue means income in the history chart below, and green
  // is the savings line of this one. The fill carries the sign, green above
  // zero and amber under it.
  const balanceFillColor = colorWithAlpha(theme.savings, 0.15);
  const negativeFillColor = colorWithAlpha(theme.negative, 0.15);

  const datasets: ChartConfiguration['data']['datasets'] = [
    {
      data: balanceData,
      label: labels.available,
      borderColor: theme.tickColor,
      fill: 'origin',
      backgroundColor: ((context: { chart: Chart }) => {
        const yScale = context.chart.scales['y'];
        const chartArea = context.chart.chartArea;
        if (!yScale || !chartArea || !chartArea.bottom) {
          return balanceFillColor;
        }
        const zeroY = yScale.getPixelForValue(0);
        const gradient = context.chart.ctx.createLinearGradient(
          0,
          chartArea.top,
          0,
          chartArea.bottom,
        );
        const ratio = Math.max(
          0,
          Math.min(
            1,
            (zeroY - chartArea.top) / (chartArea.bottom - chartArea.top),
          ),
        );
        gradient.addColorStop(0, balanceFillColor);
        gradient.addColorStop(ratio, balanceFillColor);
        gradient.addColorStop(ratio, negativeFillColor);
        gradient.addColorStop(1, negativeFillColor);
        return gradient;
      }) as unknown as string,
      pointBackgroundColor: theme.tickColor,
      pointBorderColor: theme.tickColor,
    },
  ];

  if (hasSavings) {
    datasets.push({
      data: savingsData,
      label: labels.cumulatedSavings,
      borderColor: theme.savings,
      backgroundColor: colorWithAlpha(theme.savings, 0.1),
      fill: true,
      pointBackgroundColor: theme.savings,
      borderDash: [6, 4],
      borderWidth: 2,
    } as ChartConfiguration['data']['datasets'][number]);
  }

  return {
    labels: withBudget.map((f) => formatShortMonth(f.month, locale)),
    datasets,
  };
}

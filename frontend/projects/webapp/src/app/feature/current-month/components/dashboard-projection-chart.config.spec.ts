import type { UpcomingMonthForecast } from '../services/dashboard-state';
import type { ChartThemeColors } from '@core/chart/chart-theme';
import { buildProjectionChartData } from './dashboard-projection-chart.config';

const mockTheme: ChartThemeColors = {
  income: '#4caf50',
  expense: '#f44336',
  savings: '#2196f3',
  negative: '#ff5722',
  tickColor: '#666',
  gridColor: '#eee',
  tooltipBg: '#333',
};

function makeForecast(
  overrides: Partial<UpcomingMonthForecast> & { month: number },
): UpcomingMonthForecast {
  return {
    year: 2026,
    hasBudget: true,
    income: null,
    expenses: null,
    savings: null,
    ...overrides,
  };
}

const LABELS = {
  available: 'Disponible',
  cumulatedSavings: 'Épargne cumulée',
};

const build = (
  forecasts: UpcomingMonthForecast[],
  theme: ChartThemeColors | null = mockTheme,
) => buildProjectionChartData(forecasts, theme, 'fr-CH', LABELS);

describe('buildProjectionChartData', () => {
  it('should return empty data when no forecasts have budgets', () => {
    expect(build([makeForecast({ month: 4, hasBudget: false })])).toEqual({
      datasets: [],
      labels: [],
    });
  });

  it('should return empty data when theme is null', () => {
    const forecast = makeForecast({
      month: 4,
      income: 5000,
      expenses: 3000,
      savings: 500,
    });

    expect(build([forecast], null).datasets).toEqual([]);
  });

  // The expenses of a month already contain its savings: taking them off twice
  // showed -1000 for the first row.
  it.each([
    ['savings inside the expenses', [[5000, 4500, 1500]], [500]],
    ['no savings', [[5000, 3000, 0]], [2000]],
    ['expenses above the income', [[3000, 4000, 1000]], [-1000]],
    ['an amount that is not known', [[null, null, null]], [0]],
    [
      'several months',
      [
        [5000, 4500, 1500],
        [5200, 4000, 1000],
        [5000, 5000, 2000],
      ],
      [500, 1200, 0],
    ],
  ])('should draw income minus expenses: %s', (_, months, balances) => {
    const forecasts = months.map(([income, expenses, savings], index) =>
      makeForecast({ month: 4 + index, income, expenses, savings }),
    );

    expect(build(forecasts).datasets[0].data).toEqual(balances);
  });

  it('should add up the savings month after month', () => {
    const { datasets } = build([
      makeForecast({ month: 4, income: 5000, expenses: 4500, savings: 500 }),
      makeForecast({ month: 5, income: 5000, expenses: 4300, savings: 300 }),
    ]);

    expect(datasets.find((d) => d.label === 'Épargne cumulée')?.data).toEqual([
      500, 800,
    ]);
  });

  it('should not include savings dataset when all savings are zero', () => {
    const { datasets } = build([
      makeForecast({ month: 4, income: 5000, expenses: 3000, savings: 0 }),
    ]);

    expect(datasets.map((d) => d.label)).toEqual(['Disponible']);
  });

  it('should name the months that have a budget with their short names', () => {
    const { labels } = build([
      makeForecast({ month: 4, income: 100, expenses: 50, savings: 0 }),
      makeForecast({ month: 5, hasBudget: false }),
      makeForecast({ month: 6, income: 100, expenses: 50, savings: 0 }),
    ]);

    expect(labels).toEqual(['Avr.', 'Juin']);
  });
});

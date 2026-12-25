import {
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { SectionHeader } from '@ui/section-header/section-header';
import { AmountsVisibilityService } from '@core/amounts-visibility/amounts-visibility.service';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { BaseChartDirective } from 'ng2-charts';
import { type ChartConfiguration } from 'chart.js';
import type { HistoryDataPoint } from '../services/dashboard-state';
import { UserSettingsStore } from '@core/user-settings';
import { StateCard } from '@ui/state-card/state-card';
import {
  colorWithAlpha,
  formatShortMonth,
  injectChartTheme,
  moneyChartOptions,
} from '@core/chart/chart-theme';
import { formatAmount } from 'pulpe-shared';

@Component({
  selector: 'pulpe-dashboard-history-chart',
  imports: [SectionHeader, BaseChartDirective, TranslocoPipe, StateCard],
  template: `
    <div class="flex flex-col w-full h-full">
      <pulpe-section-header
        class="mb-4"
        icon="bar_chart"
        [title]="'currentMonth.historyTitle' | transloco"
      >
        <p class="text-body-small text-on-surface-variant font-medium mt-0.5">
          {{ 'currentMonth.historySubtitle' | transloco }}
        </p>
      </pulpe-section-header>

      <div
        class="bg-surface-container-low rounded-3xl py-4 px-4 flex-1 flex flex-col justify-center min-h-[300px]"
      >
        <!-- The failure first and the empty state last, on its own condition:
             hasData also waits for the theme, so a trailing @else would say
             « no history yet » for one frame. -->
        @if (hasError()) {
          <!-- A failed request arrives here as an empty list, which would read
               as a user without history. -->
          <pulpe-state-card
            [compact]="true"
            testId="history-chart-error"
            [title]="'currentMonth.historyErrorTitle' | transloco"
            [message]="'currentMonth.historyErrorMessage' | transloco"
            [actionLabel]="'common.retry' | transloco"
            (action)="retry.emit()"
          />
        } @else if (hasData()) {
          <div class="flex-1 relative w-full h-full">
            <!-- A bare <canvas> is absent from the accessibility tree. -->
            <!-- The label spells out the amounts, and a session replay
                 records attributes unless the element carries
                 ph-no-capture. amounts-visible keeps the blur off a chart
                 that masks itself. -->
            <canvas
              baseChart
              role="img"
              class="ph-no-capture amounts-visible"
              [attr.aria-label]="chartAriaLabel()"
              [data]="chartData()"
              [options]="chartOptions()"
              [type]="chartType"
            ></canvas>
          </div>
        } @else if (isEmpty()) {
          <pulpe-state-card
            variant="empty"
            [compact]="true"
            [title]="'currentMonth.historyEmptyTitle' | transloco"
            [message]="'currentMonth.historyEmptyMessage' | transloco"
          />
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class DashboardHistoryChart {
  readonly #amountsVisibility = inject(AmountsVisibilityService);
  readonly #locale = inject(LOCALE_ID);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettings = inject(UserSettingsStore);
  readonly history = input.required<HistoryDataPoint[]>();
  readonly hasError = input(false);
  readonly retry = output<void>();

  readonly chartType = 'bar' as const;

  readonly #historyIncomeLabel = this.#transloco.translate(
    'currentMonth.historyIncomeLabel',
  );
  readonly #historyExpensesLabel = this.#transloco.translate(
    'currentMonth.historyExpensesLabel',
  );
  readonly #historySavingsLabel = this.#transloco.translate(
    'currentMonth.historySavingsLabel',
  );
  readonly #historyAvgIncomeLabel = this.#transloco.translate(
    'currentMonth.historyAvgIncomeLabel',
  );

  readonly #theme = injectChartTheme();

  readonly hasData = computed(
    () => this.#theme() !== null && this.history().length > 0,
  );

  readonly isEmpty = computed(() => this.history().length === 0);

  readonly chartData = computed<ChartConfiguration['data']>(() => {
    const data = this.history();
    const theme = this.#theme();
    const hasSavingsData = data.some((d) => d.savings > 0);

    // The last month is not over, so its columns are lighter: at full weight it
    // would read as spending going down. Not below 0.8, where amber is at
    // 3.29:1: WCAG asks 3:1.
    const dimCurrentMonth = (color: string) =>
      data.map((_, index) =>
        index === data.length - 1 ? colorWithAlpha(color, 0.8) : color,
      );

    const datasets: ChartConfiguration['data']['datasets'] = [
      {
        data: data.map((d) => d.income),
        label: this.#historyIncomeLabel,
        backgroundColor: dimCurrentMonth(theme?.income ?? ''),
        borderRadius: 4,
        barPercentage: 0.6,
        categoryPercentage: 0.8,
      },
      {
        data: data.map((d) => d.expenses),
        label: this.#historyExpensesLabel,
        backgroundColor: dimCurrentMonth(theme?.expense ?? ''),
        borderRadius: 4,
        barPercentage: 0.6,
        categoryPercentage: 0.8,
      },
    ];

    if (hasSavingsData) {
      datasets.push({
        data: data.map((d) => d.savings),
        label: this.#historySavingsLabel,
        backgroundColor: dimCurrentMonth(theme?.savings ?? ''),
        borderRadius: 4,
        barPercentage: 0.6,
        categoryPercentage: 0.8,
      });
    }

    if (data.length > 0) {
      const avgIncome =
        data.reduce((sum, d) => sum + d.income, 0) / data.length;
      datasets.push({
        type: 'line',
        data: Array(data.length).fill(avgIncome),
        label: this.#historyAvgIncomeLabel,
        borderColor: colorWithAlpha(theme?.income ?? '', 0.38),
        borderDash: [6, 4],
        borderWidth: 2,
        pointRadius: 0,
        fill: false,
        backgroundColor: 'transparent',
      });
    }

    return {
      labels: data.map((d) => formatShortMonth(d.month, this.#locale)),
      datasets,
    };
  });

  // The three series, their average and the latest month, as the chart draws
  // them.
  protected readonly chartAriaLabel = computed(() => {
    const data = this.history();
    if (data.length === 0) return '';
    const currency = this.#userSettings.currency();
    const last = data[data.length - 1];

    // The spoken label obeys the hide-amounts toggle too; how many months it
    // covers stays readable.
    if (this.#amountsVisibility.amountsHidden()) {
      return this.#transloco.translate('currentMonth.historyChartAriaHidden', {
        count: data.length,
        first: formatShortMonth(data[0].month, this.#locale),
        last: formatShortMonth(last.month, this.#locale),
      });
    }

    return this.#transloco.translate('currentMonth.historyChartAria', {
      count: data.length,
      first: formatShortMonth(data[0].month, this.#locale),
      last: formatShortMonth(last.month, this.#locale),
      avgIncome: formatAmount(
        data.reduce((sum, d) => sum + d.income, 0) / data.length,
        currency,
        'code',
      ),
      lastIncome: formatAmount(last.income, currency, 'code'),
      lastExpenses: formatAmount(last.expenses, currency, 'code'),
      lastSavings: formatAmount(last.savings, currency, 'code'),
    });
  });

  readonly chartOptions = computed<ChartConfiguration['options']>(() => {
    const options = moneyChartOptions({
      theme: this.#theme(),
      amountsHidden: this.#amountsVisibility.amountsHidden(),
      currency: this.#userSettings.currency(),
      tickSize: 12,
    });
    const { x, y } = options.scales;
    return {
      ...options,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { ...x, border: { display: false } },
        y: { ...y, border: { display: false, dash: [4, 4] } },
      },
    };
  });
}

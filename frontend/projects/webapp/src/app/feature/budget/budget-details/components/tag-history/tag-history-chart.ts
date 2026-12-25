import { Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { AmountsVisibilityService } from '@core/amounts-visibility/amounts-visibility.service';
import {
  colorWithAlpha,
  formatCurrency,
  formatShortMonth,
  injectChartTheme,
  moneyChartOptions,
  type ChartThemeColors,
} from '@core/chart/chart-theme';
import type { ChartConfiguration, ChartType } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';
import type { SupportedCurrency, TagHistoryMonth } from 'pulpe-shared';

interface TagHistoryChartLabels {
  planned: string;
  actual: string;
}

export function buildTagHistoryChartData(
  periods: readonly TagHistoryMonth[],
  theme: ChartThemeColors | null,
  locale: string,
  labels: TagHistoryChartLabels,
): ChartConfiguration['data'] {
  return {
    labels: periods.map(
      (period) =>
        `${formatShortMonth(period.month, locale)} ${String(period.year).slice(-2)}`,
    ),
    datasets: [
      {
        data: periods.map((period) => period.plannedAmount),
        label: labels.planned,
        backgroundColor: colorWithAlpha(theme?.tickColor ?? '', 0.35),
        borderRadius: 4,
        barPercentage: 0.65,
        categoryPercentage: 0.8,
      },
      {
        data: periods.map((period) => period.actualAmount),
        label: labels.actual,
        backgroundColor: theme?.expense ?? '',
        borderRadius: 4,
        barPercentage: 0.65,
        categoryPercentage: 0.8,
      },
    ],
  };
}

@Component({
  selector: 'pulpe-tag-history-chart',
  imports: [BaseChartDirective],
  template: `
    <div class="flex min-w-0 flex-col gap-2">
      <div class="relative h-[260px] min-w-0 w-full">
        <canvas
          baseChart
          aria-hidden="true"
          [data]="chartData()"
          [options]="chartOptions()"
          [type]="chartType"
        ></canvas>
      </div>
      <p
        class="ph-no-capture sr-only"
        aria-live="polite"
        data-testid="tag-history-aria"
      >
        {{ ariaSentence() }}
      </p>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  `,
})
export class TagHistoryChart {
  readonly #locale = inject(LOCALE_ID);
  readonly #transloco = inject(TranslocoService);
  readonly #amountsVisibility = inject(AmountsVisibilityService);

  readonly periods = input.required<readonly TagHistoryMonth[]>();
  readonly selectedTagName = input.required<string>();
  readonly currency = input.required<SupportedCurrency>();
  readonly totalActual = input.required<number>();
  readonly monthlyAverageActual = input.required<number>();

  readonly #theme = injectChartTheme();
  readonly chartType: ChartType = 'bar';
  readonly #labels: TagHistoryChartLabels = {
    planned: this.#transloco.translate('tagHistory.plannedSeries'),
    actual: this.#transloco.translate('tagHistory.actualSeries'),
  };

  readonly chartData = computed(() =>
    buildTagHistoryChartData(
      this.periods(),
      this.#theme(),
      this.#locale,
      this.#labels,
    ),
  );

  readonly chartOptions = computed<ChartConfiguration['options']>(() => {
    const options = moneyChartOptions({
      theme: this.#theme(),
      amountsHidden: this.#amountsVisibility.amountsHidden(),
      currency: this.currency(),
    });
    const { x, y } = options.scales;
    return {
      ...options,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          ...x,
          border: { display: false },
          ticks: { ...x.ticks, maxRotation: 0, autoSkipPadding: 12 },
        },
        y: { ...y, border: { display: false, dash: [4, 4] } },
      },
    };
  });

  readonly ariaSentence = computed(() => {
    const months = this.periods().length;
    if (months === 0) return '';
    if (this.#amountsVisibility.amountsHidden()) {
      return this.#transloco.translate('tagHistory.chartAriaHidden', {
        tag: this.selectedTagName(),
        months,
      });
    }
    return this.#transloco.translate('tagHistory.chartAria', {
      tag: this.selectedTagName(),
      months,
      total: formatCurrency(this.totalActual(), this.currency()),
      average: formatCurrency(this.monthlyAverageActual(), this.currency()),
    });
  });
}

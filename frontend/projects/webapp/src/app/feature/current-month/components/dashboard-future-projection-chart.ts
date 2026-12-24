import {
  afterRenderEffect,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { SectionHeader } from '@ui/section-header/section-header';
import { AmountsVisibilityService } from '@core/amounts-visibility/amounts-visibility.service';
import { UserSettingsStore } from '@core/user-settings';
import { StateCard } from '@ui/state-card/state-card';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { ThemeService } from '@core/theme/theme.service';
import { BaseChartDirective } from 'ng2-charts';
import type { ChartType } from 'chart.js';
import type { UpcomingMonthForecast } from '../services/dashboard-state';
import {
  type ChartThemeColors,
  resolveChartThemeColors,
  formatShortMonth,
  formatCurrencyForAria,
} from '@core/chart/chart-theme';
import {
  buildProjectionChartOptions,
  buildProjectionChartData,
} from './dashboard-projection-chart.config';

@Component({
  selector: 'pulpe-dashboard-future-projection-chart',
  imports: [
    SectionHeader,
    MatIconModule,
    MatTooltipModule,
    BaseChartDirective,
    TranslocoPipe,
    StateCard,
  ],
  template: `
    <div class="flex flex-col h-full w-full">
      <!-- Same header as the chart stacked under it, so the two panels line
           up. -->
      <pulpe-section-header
        class="mb-4"
        icon="trending_up"
        [title]="'currentMonth.projectionTitle' | transloco"
      >
        <p class="text-body-small text-on-surface-variant font-medium mt-0.5">
          {{ 'currentMonth.projectionSubtitle' | transloco }}
        </p>
      </pulpe-section-header>

      <div
        class="bg-surface-container-low rounded-3xl py-4 px-4 flex-1 flex flex-col justify-center"
        [class.min-h-75]="hasData()"
      >
        <!-- The failure first and the empty state last, on its own condition:
             hasData also waits for the theme, so a trailing @else would say
             « nothing planned » for one frame. -->
        @if (hasError()) {
          <!-- A failed request arrives here as an empty list, which would
               invite the user to create months that already exist. -->
          <pulpe-state-card
            [compact]="true"
            testId="projection-chart-error"
            [title]="'currentMonth.projectionErrorTitle' | transloco"
            [message]="'currentMonth.projectionErrorMessage' | transloco"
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
          @if (missingMonthsCount() > 0) {
            <!-- A button, so that « crée-les » leads somewhere and the keyboard
                 reaches the month list held by the tooltip. -->
            <button
              type="button"
              class="flex items-center gap-2 mt-3 px-2 py-2 w-full text-start rounded-xl cursor-pointer bg-surface-container hover:bg-on-surface/8 motion-safe:transition-colors"
              [matTooltip]="missingMonthsTooltip()"
              matTooltipPosition="above"
              (click)="createMissingBudgets.emit()"
              data-testid="projection-missing-budgets-button"
            >
              <!-- An action icon and a surface one step up from the panel, so
                   that it looks like a button. -->
              <mat-icon
                class="text-on-surface-variant shrink-0"
                aria-hidden="true"
                >add</mat-icon
              >
              <!-- Transloco has no plural rule here, so a count of one has its
                   own text. -->
              <span class="text-body-small text-on-surface-variant">
                @if (missingMonthsCount() === 1) {
                  {{
                    'currentMonth.projectionMissingBudgetSingular' | transloco
                  }}
                } @else {
                  {{
                    'currentMonth.projectionMissingBudget'
                      | transloco: { count: missingMonthsCount() }
                  }}
                }
              </span>
            </button>
          }
        } @else if (isEmpty()) {
          <pulpe-state-card
            variant="empty"
            [compact]="true"
            [title]="'currentMonth.projectionEmptyTitle' | transloco"
            [message]="'currentMonth.projectionEmptyMessage' | transloco"
          />
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export class DashboardFutureProjectionChart {
  readonly #doc = inject(DOCUMENT);
  readonly #themeService = inject(ThemeService);
  readonly #amountsVisibility = inject(AmountsVisibilityService);
  readonly #locale = inject(LOCALE_ID);
  readonly #transloco = inject(TranslocoService);
  readonly #userSettings = inject(UserSettingsStore);
  readonly forecasts = input.required<UpcomingMonthForecast[]>();
  readonly hasError = input(false);
  readonly createMissingBudgets = output<void>();
  readonly retry = output<void>();

  readonly #projectionBalanceLabel = this.#transloco.translate(
    'currentMonth.projectionBalanceLabel',
  );
  readonly #projectionCumulatedSavingsLabel = this.#transloco.translate(
    'currentMonth.projectionCumulatedSavingsLabel',
  );

  readonly #theme = signal<ChartThemeColors | null>(null);

  constructor() {
    // The class on <html> flips when the OS theme changes, so the colours
    // read from it must be resolved again, not only once at first render.
    afterRenderEffect(() => {
      this.#themeService.isDark();
      this.#theme.set(resolveChartThemeColors(this.#doc));
    });
  }

  readonly hasData = computed(() => {
    const data = this.forecasts();
    return (
      this.#theme() !== null &&
      data &&
      data.length > 0 &&
      data.some((f) => f.hasBudget)
    );
  });

  readonly isEmpty = computed(() => !this.forecasts().some((f) => f.hasBudget));

  readonly missingMonthsCount = computed(
    () => this.forecasts().filter((f) => !f.hasBudget).length,
  );

  protected readonly missingMonthsTooltip = computed(() => {
    const months = this.forecasts()
      .filter((f) => !f.hasBudget)
      .map((f) => `${formatShortMonth(f.month, this.#locale)} ${f.year}`)
      .join(', ');
    return this.#transloco.translate('currentMonth.projectionMissingMonths', {
      months,
    });
  });

  readonly chartType: ChartType = 'line';

  readonly chartOptions = computed(() =>
    buildProjectionChartOptions(
      this.#theme(),
      this.#amountsVisibility.amountsHidden(),
      this.#userSettings.currency(),
    ),
  );

  readonly chartData = computed(() =>
    buildProjectionChartData(this.forecasts(), this.#theme(), this.#locale, {
      available: this.#projectionBalanceLabel,
      cumulatedSavings: this.#projectionCumulatedSavingsLabel,
    }),
  );

  // The first and last values of the two series drawn by
  // `buildProjectionChartData`.
  protected readonly chartAriaLabel = computed(() => {
    const months = this.forecasts().filter((f) => f.hasBudget);
    if (months.length === 0) return '';
    const currency = this.#userSettings.currency();
    const balanceOf = (f: UpcomingMonthForecast) =>
      (f.income ?? 0) - (f.expenses ?? 0);
    const last = months[months.length - 1];

    // The spoken label obeys the hide-amounts toggle too.
    if (this.#amountsVisibility.amountsHidden()) {
      return this.#transloco.translate(
        'currentMonth.projectionChartAriaHidden',
        {
          count: months.length,
          first: formatShortMonth(months[0].month, this.#locale),
          last: formatShortMonth(last.month, this.#locale),
        },
      );
    }

    return this.#transloco.translate('currentMonth.projectionChartAria', {
      count: months.length,
      first: formatShortMonth(months[0].month, this.#locale),
      last: formatShortMonth(last.month, this.#locale),
      firstBalance: formatCurrencyForAria(balanceOf(months[0]), currency),
      lastBalance: formatCurrencyForAria(balanceOf(last), currency),
      totalSavings: formatCurrencyForAria(
        months.reduce((sum, f) => sum + (f.savings ?? 0), 0),
        currency,
      ),
    });
  });
}

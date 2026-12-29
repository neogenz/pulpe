import { Component, DestroyRef, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { DashboardHero } from '@ui/dashboard-hero/dashboard-hero';
import {
  BudgetFinancialOverview,
  type FinancialTotals,
} from '@ui/budget-financial-overview/budget-financial-overview';
import { ThemeService } from '@core/theme';
import { ErrorAlert } from '@ui/error-alert';
import { FinancialPills } from '@ui/financial-pills/financial-pills';
import { LoadingButton } from '@ui/loading-button';
import { StateCard } from '@ui/state-card/state-card';

@Component({
  selector: 'pulpe-design-system-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatButtonToggleModule,
    DashboardHero,
    BudgetFinancialOverview,
    ErrorAlert,
    FinancialPills,
    LoadingButton,
    StateCard,
  ],
  template: `
    <div class="py-6 space-y-12">
      <!-- Page Header -->
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <mat-icon>palette</mat-icon>
          <h1 class="text-headline-large font-bold">Design System</h1>
        </div>
        <mat-button-toggle-group
          [value]="themeService.isDark() ? 'dark' : 'light'"
          (change)="onThemeChange($event.value)"
          class="text-label-medium"
        >
          <mat-button-toggle value="light">
            <mat-icon class="mat-icon-sm">light_mode</mat-icon>
            Light
          </mat-button-toggle>
          <mat-button-toggle value="dark">
            <mat-icon class="mat-icon-sm">dark_mode</mat-icon>
            Dark
          </mat-button-toggle>
        </mat-button-toggle-group>
      </div>

      <!-- Section: Dashboard Hero -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Dashboard Hero
        </h2>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              On-track (comfortable)
            </p>
            <pulpe-dashboard-hero
              [currency]="'CHF'"
              [expenses]="-1500"
              [available]="4000"
              [remaining]="2500"
              [budgetConsumedPercentage]="37"
              [realizedExpenses]="1100"
              [realizedPercentage]="28"
              [elapsedDayOfPeriod]="15"
              [period]="{ month: 1, year: 2026 }"
              [periodDates]="mockPeriodDates"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              Almost spent (&gt;90%, green)
            </p>
            <pulpe-dashboard-hero
              [currency]="'CHF'"
              [expenses]="-3700"
              [available]="4000"
              [remaining]="300"
              [budgetConsumedPercentage]="92"
              [realizedExpenses]="2900"
              [realizedPercentage]="73"
              [elapsedDayOfPeriod]="23"
              [period]="{ month: 1, year: 2026 }"
              [periodDates]="mockPeriodDates"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              Over-budget (deficit)
            </p>
            <pulpe-dashboard-hero
              [currency]="'CHF'"
              [expenses]="-4500"
              [available]="4000"
              [remaining]="-500"
              [budgetConsumedPercentage]="112"
              [realizedExpenses]="3600"
              [realizedPercentage]="90"
              [elapsedDayOfPeriod]="27"
              [paceStatus]="'tight'"
              [period]="{ month: 1, year: 2026 }"
              [periodDates]="mockPeriodDates"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              Plan exceeds income (amber, "Il manque pour équilibrer")
            </p>
            <pulpe-dashboard-hero
              [currency]="'CHF'"
              [expenses]="-4500"
              [available]="4000"
              [remaining]="-500"
              [budgetConsumedPercentage]="112"
              [realizedExpenses]="0"
              [realizedPercentage]="0"
              [elapsedDayOfPeriod]="12"
              [planExceedsAvailable]="true"
              [period]="{ month: 1, year: 2026 }"
              [periodDates]="mockPeriodDates"
            />
          </div>
        </div>
      </section>

      <!-- Section: Budget Financial Overview -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Budget Financial Overview
        </h2>
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">Comfortable</p>
            <pulpe-budget-financial-overview
              [currency]="'CHF'"
              [totals]="comfortableTotals"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">Warning</p>
            <pulpe-budget-financial-overview
              [currency]="'CHF'"
              [totals]="warningTotals"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">Deficit</p>
            <pulpe-budget-financial-overview
              [currency]="'CHF'"
              [totals]="deficitTotals"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              With rollover
            </p>
            <pulpe-budget-financial-overview
              [currency]="'CHF'"
              [totals]="comfortableTotals"
              [rollover]="177"
            />
          </div>
          <div class="space-y-2">
            <p class="text-label-large text-on-surface-variant">
              With negative rollover
            </p>
            <pulpe-budget-financial-overview
              [currency]="'CHF'"
              [totals]="deficitTotals"
              [rollover]="-240"
            />
          </div>
        </div>
      </section>

      <!-- Section: Financial Colors -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Financial Colors
        </h2>

        <h3 class="text-title-medium">Text Colors</h3>
        <div class="flex flex-wrap gap-4">
          @for (color of financialColors; track color.token) {
            <div class="flex flex-col items-center gap-1">
              <div
                class="w-12 h-12 rounded-lg"
                [style.background-color]="'var(' + color.token + ')'"
              ></div>
              <span class="text-label-small text-on-surface-variant">{{
                color.label
              }}</span>
              <code
                class="text-label-small font-mono text-on-surface-variant/60"
                >{{ color.token }}</code
              >
            </div>
          }
        </div>

        <h3 class="text-title-medium">Container Colors</h3>
        <div class="flex flex-wrap gap-4">
          @for (color of financialContainers; track color.token) {
            <div class="flex flex-col items-center gap-1">
              <div
                class="w-12 h-12 rounded-lg border border-outline-variant"
                [style.background-color]="'var(' + color.token + ')'"
              ></div>
              <span class="text-label-small text-on-surface-variant">{{
                color.label
              }}</span>
              <code
                class="text-label-small font-mono text-on-surface-variant/60"
                >{{ color.token }}</code
              >
            </div>
          }
        </div>

        <h3 class="text-title-medium">Hero Gradient Colors</h3>
        <div class="flex flex-wrap gap-4">
          @for (color of heroColors; track color.token) {
            <div class="flex flex-col items-center gap-1">
              <div
                class="w-16 h-12 rounded-lg flex items-center justify-center"
                [style.background-color]="'var(' + color.token + ')'"
                [style.color]="'var(' + color.textToken + ')'"
              >
                <span class="text-label-small font-bold">Aa</span>
              </div>
              <span class="text-label-small text-on-surface-variant">{{
                color.label
              }}</span>
              <code
                class="text-label-small font-mono text-on-surface-variant/60"
                >{{ color.token }}</code
              >
            </div>
          }
        </div>
      </section>

      <!-- Section: Buttons -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Buttons
        </h2>
        <p class="text-body-medium text-on-surface-variant">
          One filled button per screen; the rest step down.
        </p>
        <div class="flex flex-wrap items-center gap-4">
          <button matButton="filled">Filled</button>
          <button matButton="tonal">Tonal</button>
          <button matButton="outlined">Outlined</button>
          <button matButton>Text</button>
          <button matIconButton aria-label="Icon button">
            <mat-icon>more_vert</mat-icon>
          </button>
          <button matButton="filled" disabled>Disabled</button>
        </div>
        <div class="flex flex-wrap items-start gap-4">
          <pulpe-loading-button
            [fullWidth]="false"
            type="button"
            loadingText="Saving"
            icon="check"
          >
            Loading button
          </pulpe-loading-button>
          <pulpe-loading-button
            [fullWidth]="false"
            type="button"
            [loading]="true"
            loadingText="Saving"
          >
            Loading button
          </pulpe-loading-button>
        </div>
      </section>

      <!-- Section: Feedback -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Financial pills, alert and state cards
        </h2>
        <pulpe-financial-pills
          [totals]="{ income: 5000, expenses: 2000, savings: 500 }"
        />
        <pulpe-error-alert message="Something did not work, try again." />
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <pulpe-state-card
            variant="error"
            title="Could not load"
            message="Check your connection and try again."
            actionLabel="Retry"
          />
          <pulpe-state-card
            variant="empty"
            title="Nothing here yet"
            message="Add a first item to see it here."
            actionLabel="Add"
          />
        </div>
      </section>

      <!-- Section: Radius and motion tokens -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Radius and motion
        </h2>
        <div class="flex flex-wrap gap-4">
          @for (radius of radii; track radius) {
            <div class="flex flex-col items-center gap-1">
              <div
                class="size-16 bg-surface-container-high"
                [class]="radius"
              ></div>
              <code
                class="text-label-small font-mono text-on-surface-variant"
                >{{ radius }}</code
              >
            </div>
          }
        </div>
        <ul class="space-y-1">
          @for (token of motionTokens; track token) {
            <li>
              <code
                class="text-label-medium font-mono text-on-surface-variant"
                >{{ token }}</code
              >
            </li>
          }
        </ul>
      </section>

      <!-- Section: Typography -->
      <section class="space-y-4">
        <h2
          class="text-headline-medium font-semibold border-b border-outline-variant pb-2"
        >
          Typography Scale
        </h2>
        <div class="space-y-3">
          @for (scale of typographyScales; track scale) {
            <div class="flex items-baseline gap-4">
              <code
                class="text-label-small text-on-surface-variant w-44 shrink-0 font-mono"
                >{{ scale }}</code
              >
              <span [class]="scale">Le budget de janvier</span>
            </div>
          }
        </div>
      </section>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export default class DesignSystemPage {
  protected readonly themeService = inject(ThemeService);
  readonly #destroyRef = inject(DestroyRef);

  constructor() {
    this.#destroyRef.onDestroy(() => this.themeService.forceTheme(null));
  }

  protected onThemeChange(value: 'light' | 'dark'): void {
    this.themeService.forceTheme(value);
  }

  readonly mockPeriodDates = {
    startDate: new Date(2026, 0, 1),
    endDate: new Date(2026, 0, 31),
  };

  // Comfortable: income 5000, expenses 2000, savings 500 -> remaining 2500
  readonly comfortableTotals: FinancialTotals = {
    income: 5000,
    expenses: 2000,
    savings: 500,
    remaining: 2500,
  };

  // Warning: income 5000, expenses 4200, savings 500 -> remaining 300
  readonly warningTotals: FinancialTotals = {
    income: 5000,
    expenses: 4200,
    savings: 500,
    remaining: 300,
  };

  // Deficit: income 5000, expenses 5200, savings 500 -> remaining -700
  readonly deficitTotals: FinancialTotals = {
    income: 5000,
    expenses: 5200,
    savings: 500,
    remaining: -700,
  };

  readonly financialColors = [
    { token: '--pulpe-financial-income', label: 'Income' },
    { token: '--pulpe-financial-expense', label: 'Expense' },
    { token: '--pulpe-financial-savings', label: 'Savings' },
    { token: '--pulpe-financial-negative', label: 'Negative' },
    { token: '--pulpe-financial-critical', label: 'Critical' },
  ];

  readonly financialContainers = [
    { token: '--pulpe-financial-income-light', label: 'Income Light' },
    { token: '--pulpe-financial-expense-light', label: 'Expense Light' },
    { token: '--pulpe-financial-savings-light', label: 'Savings Light' },
  ];

  readonly heroColors = [
    {
      token: '--pulpe-hero-primary',
      label: 'Hero Primary',
      textToken: '--pulpe-hero-primary-text',
    },
    {
      token: '--pulpe-hero-warning',
      label: 'Hero Warning',
      textToken: '--pulpe-hero-warning-text',
    },
    {
      token: '--pulpe-hero-error',
      label: 'Hero Error',
      textToken: '--pulpe-hero-error-text',
    },
  ];

  // Full class names, so Tailwind's scanner generates each one.
  readonly radii = [
    'rounded-corner-extra-small',
    'rounded-corner-small',
    'rounded-corner-medium',
    'rounded-corner-large',
    'rounded-corner-extra-large',
    'rounded-corner-full',
  ];

  readonly motionTokens = [
    '--pulpe-motion-fast (150ms)',
    '--pulpe-motion-base (220ms)',
    '--pulpe-motion-slow (320ms)',
    '--pulpe-motion-exit (160ms)',
    '--pulpe-ease-standard',
    '--pulpe-ease-emphasized',
    '--pulpe-ease-exit',
  ];

  readonly typographyScales = [
    'text-display-large',
    'text-display-medium',
    'text-display-small',
    'text-headline-large',
    'text-headline-medium',
    'text-headline-small',
    'text-title-large',
    'text-title-medium',
    'text-title-small',
    'text-body-large',
    'text-body-medium',
    'text-body-small',
    'text-label-large',
    'text-label-medium',
    'text-label-small',
  ];
}

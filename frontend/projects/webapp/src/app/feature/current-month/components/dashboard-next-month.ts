import {
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { SectionHeader } from '@ui/section-header/section-header';
import { StateCard } from '@ui/state-card/state-card';
import { TranslocoPipe } from '@jsverse/transloco';
import type { UpcomingMonthForecast } from '../services/dashboard-state';
import type { SupportedCurrency } from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';

@Component({
  selector: 'pulpe-dashboard-next-month',
  imports: [
    SectionHeader,
    MatIconModule,
    MatButtonModule,
    TranslocoPipe,
    AppCurrencyPipe,
    StateCard,
  ],
  template: `
    <div class="flex flex-col w-full h-full">
      <pulpe-section-header
        class="mb-4"
        icon="event_upcoming"
        [title]="'currentMonth.nextMonthTitle' | transloco"
      >
        <p
          class="text-body-small text-on-surface-variant font-medium mt-0.5 capitalize"
        >
          {{ monthName() }} {{ forecast().year }}
        </p>

        <ng-container ngProjectAs="[action]">
          <!-- Opens the list of budgets: the forecast knows the month, not the
               id of its budget. -->
          @if (hasBudget() && !hasError()) {
            <button
              matButton
              class="shrink-0"
              [attr.aria-label]="'currentMonth.viewNextMonthBudget' | transloco"
              (click)="navigateToBudgets.emit()"
            >
              {{ 'currentMonth.viewBudgets' | transloco }}
            </button>
          }
        </ng-container>
      </pulpe-section-header>

      <div
        class="bg-surface-container-low rounded-3xl p-5 flex-1 flex flex-col justify-center"
      >
        <!-- The error stays inside the card, so the month it is about stays
             readable. -->
        @if (hasError()) {
          <pulpe-state-card
            [compact]="true"
            testId="next-month-error"
            [title]="'currentMonth.nextMonthErrorTitle' | transloco"
            [message]="'currentMonth.nextMonthErrorMessage' | transloco"
            [actionLabel]="'common.retry' | transloco"
            (action)="retry.emit()"
          />
        } @else if (hasBudget()) {
          <p class="text-body-medium text-on-surface-variant text-center">
            {{ 'currentMonth.nextMonthEstimatedRollover' | transloco }}
            <span
              class="font-bold tabular-nums whitespace-nowrap ph-no-capture"
              [class]="
                estimatedRollover() >= 0
                  ? 'text-financial-savings'
                  : 'text-financial-negative'
              "
            >
              {{ estimatedRollover() | appCurrency: currency() }}
            </span>
            <!-- « Disponible » counts every forecast as spent, so only spending
                 outside or beyond the plan moves it: the condition is staying
                 inside the forecasts, not spending nothing more. -->
            {{ 'currentMonth.nextMonthRolloverAssumption' | transloco }}
          </p>
        } @else {
          <div class="flex flex-col items-center justify-center gap-3 py-4">
            <div
              class="w-16 h-16 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center"
            >
              <mat-icon class="size-9! text-[36px]!" aria-hidden="true"
                >event_busy</mat-icon
              >
            </div>
            <h3
              class="text-title-medium font-medium text-on-surface-variant text-center"
            >
              {{
                'currentMonth.nextMonthNoBudget'
                  | transloco: { month: monthName() }
              }}
            </h3>
            <button matButton="outlined" (click)="navigateToBudgets.emit()">
              <mat-icon aria-hidden="true">add</mat-icon>
              {{ 'currentMonth.nextMonthAnticipate' | transloco }}
            </button>
          </div>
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
export class DashboardNextMonth {
  readonly #monthFormatter = new Intl.DateTimeFormat(inject(LOCALE_ID), {
    month: 'long',
  });

  readonly forecast = input.required<UpcomingMonthForecast>();
  readonly estimatedRollover = input.required<number>();
  readonly currency = input<SupportedCurrency>('CHF');
  readonly hasError = input(false);

  readonly navigateToBudgets = output<void>();
  readonly retry = output<void>();

  protected readonly monthName = computed(() => {
    const f = this.forecast();
    return this.#monthFormatter.format(new Date(f.year, f.month - 1, 1));
  });

  protected readonly hasBudget = computed(() => this.forecast().hasBudget);
}

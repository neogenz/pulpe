import { Component, input, output, computed } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { type BudgetPeriod, type SupportedCurrency } from 'pulpe-shared';
import { MonthTile } from './month-tile';
import { type CalendarMonth, type CalendarYear } from './calendar-types';

@Component({
  selector: 'pulpe-year-calendar',
  imports: [MonthTile, TranslocoPipe],
  template: `
    <div
      class="w-full p-2 md:p-4"
      [attr.data-year]="calendarYear().year"
      [attr.data-testid]="'year-calendar-' + calendarYear().year"
    >
      <!-- Year Header -->
      <div class="flex items-center justify-between mb-6">
        <h2 class="text-headline-small font-semibold text-on-surface">
          {{ calendarYear().year }}
        </h2>
        <span
          class="text-label-medium text-on-surface-variant bg-surface-container px-3 py-1 rounded-full"
        >
          {{
            (budgetCount() === 1
              ? 'yearCalendar.budgetCountOne'
              : 'yearCalendar.budgetCountMany'
            ) | transloco: { count: budgetCount() }
          }}
        </span>
      </div>

      <!-- Calendar Grid -->
      <div
        class="calendar-grid grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-4 md:gap-6"
        data-tour="calendar-grid"
      >
        @for (month of calendarYear().months; track month.id) {
          <pulpe-month-tile
            [month]="month"
            [currency]="currency()"
            [currentDate]="currentDate()"
            (tileClick)="handleMonthClick($event)"
          />
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
  `,
})
export class YearCalendar {
  readonly calendarYear = input.required<CalendarYear>();
  readonly currency = input.required<SupportedCurrency>();
  readonly currentDate = input.required<BudgetPeriod>();

  readonly monthClick = output<CalendarMonth>();
  readonly createMonth = output<BudgetPeriod>();

  readonly budgetCount = computed(
    () => this.calendarYear().months.filter((m) => m.hasContent).length,
  );

  handleMonthClick(month: CalendarMonth): void {
    if (month.hasContent) {
      this.monthClick.emit(month);
    } else {
      this.createMonth.emit({ month: month.month, year: month.year });
    }
  }
}

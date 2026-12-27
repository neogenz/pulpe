import { Component, computed, inject, input, output } from '@angular/core';
import { MatRipple } from '@angular/material/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  type BudgetPeriod,
  formatAmountNumber,
  periodIndex,
  type SupportedCurrency,
} from 'pulpe-shared';
import { Amount } from '@ui/amount/amount';
import { type CalendarMonth } from './calendar-types';

@Component({
  selector: 'pulpe-month-tile',
  imports: [Amount, MatIconModule, TranslocoPipe],
  hostDirectives: [MatRipple],
  host: {
    class: 'block h-full',
    '[class]': 'hostClasses()',
    '[attr.data-current-month]': 'isCurrent() || null',
    '[attr.data-testid]': "'month-tile-' + month().month",
    '[attr.aria-label]': 'ariaLabel()',
    '(click)': 'tileClick.emit(month())',
    '(keydown.enter)': 'tileClick.emit(month())',
    '(keydown.space)': 'tileClick.emit(month()); $event.preventDefault()',
    tabindex: '0',
    role: 'button',
  },
  template: `
    <!-- Header -->
    <div class="flex flex-col gap-1 px-4 pt-4 pb-2">
      @if (isCurrent()) {
        <span
          class="self-start text-label-small px-2 py-0.5 rounded-full bg-primary text-on-primary"
        >
          {{ 'monthTile.current' | transloco }}
        </span>
      }
      <div class="flex items-center gap-2">
        @if (month().hasContent) {
          <span
            class="w-2.5 h-2.5 rounded-full shrink-0"
            [class.bg-financial-savings]="month().status === 'positive'"
            [class.bg-error]="month().status === 'negative'"
            [class.bg-outline-variant]="month().status === 'neutral'"
          ></span>
        }
        <span class="text-title-medium font-medium capitalize truncate">
          {{ monthName() }}
        </span>
      </div>
    </div>

    <!-- Content -->
    <div class="flex-1 flex flex-col items-center justify-center px-4 pb-4">
      @if (month().hasContent) {
        <div class="text-center space-y-1">
          <p class="text-label-small text-on-surface-variant uppercase">
            {{
              (month().status === 'negative'
                ? 'monthTile.deficit'
                : 'monthTile.available'
              ) | transloco
            }}
          </p>
          <div class="flex items-baseline justify-center gap-1">
            <span
              class="text-headline-medium md:text-display-small font-bold tracking-tight tabular-nums ph-no-capture"
              [class.text-financial-savings]="month().status === 'positive'"
              [class.text-error]="month().status === 'negative'"
              [class.text-on-surface]="month().status === 'neutral'"
            >
              <pulpe-amount [value]="amount()" [currency]="currency()" />
            </span>
          </div>
          @if (month().period) {
            <p class="text-label-small text-on-surface-variant mt-2">
              {{ month().period }}
            </p>
          }
        </div>
      } @else {
        <div
          class="flex flex-col items-center gap-2 text-outline transition-colors group-hover:text-primary"
        >
          <mat-icon class="text-3xl">add_circle_outline</mat-icon>
          <span class="text-label-medium">{{
            'monthTile.create' | transloco
          }}</span>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      cursor: pointer;
      min-height: 160px;
      border-radius: 1rem;
      border-width: 1px;
      transition-property: border-color, background-color, transform;
      transition-duration: var(--pulpe-motion-fast);
      transition-timing-function: var(--pulpe-ease-standard);

      &:active {
        transform: scale(0.98);
      }

      &:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }

      @media (min-width: 768px) {
        min-height: 180px;
      }

      @media (prefers-reduced-motion: reduce) {
        transition: none;
      }
    }
  `,
})
export class MonthTile {
  readonly #transloco = inject(TranslocoService);

  readonly month = input.required<CalendarMonth>();
  readonly currency = input.required<SupportedCurrency>();
  readonly currentDate = input.required<BudgetPeriod>();
  readonly tileClick = output<CalendarMonth>();

  protected readonly isCurrent = computed(
    () => periodIndex(this.month()) === periodIndex(this.currentDate()),
  );

  protected readonly monthName = computed(
    () => this.month().displayName.split(' ')[0],
  );

  protected readonly amount = computed(() => Math.abs(this.month().value ?? 0));

  protected readonly ariaLabel = computed(() => {
    const { displayName, hasContent, status } = this.month();
    if (!hasContent) {
      return `${displayName}, ${this.#transloco.translate('monthTile.createBudgetAriaLabel')}`;
    }

    // Read aloud with the ISO code, so the number is formatted apart from the symbol.
    const amount = `${formatAmountNumber(this.amount(), this.currency())} ${this.currency()}`;
    return status === 'negative'
      ? `${displayName}, ${this.#transloco.translate('monthTile.deficit')} ${amount}`
      : `${displayName}, ${amount} ${this.#transloco.translate('monthTile.availableSuffixAriaLabel')}`;
  });

  protected readonly hostClasses = computed(() => {
    const month = this.month();
    const isCurrent = this.isCurrent();
    const isPast = periodIndex(month) < periodIndex(this.currentDate());
    const isDeficit = month.hasContent && month.status === 'negative';
    // Past months sit back through a calmer surface, never through opacity,
    // which would drop their text under AA contrast.
    const style = isPast || !month.hasContent ? 'empty' : month.status;
    return {
      group: true,
      'ring-2': isCurrent,
      'ring-primary': isCurrent && !isDeficit,
      'ring-error': isCurrent && isDeficit,
      // Positive
      'bg-primary-container/20': style === 'positive',
      'border-primary/30': style === 'positive',
      'hover:border-primary/50': style === 'positive',
      // Negative
      'bg-error-container/20': style === 'negative',
      'border-error/30': style === 'negative',
      'hover:border-error/50': style === 'negative',
      // Neutral
      'bg-surface-container': style === 'neutral',
      'border-outline-variant/50': style === 'neutral',
      'hover:border-outline-variant': style === 'neutral',
      // Empty
      'bg-surface-container-low': style === 'empty',
      'border-outline-variant/30': style === 'empty',
      'hover:border-outline-variant/60': style === 'empty',
    };
  });
}

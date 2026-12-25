import { Component, computed, inject, input, output } from '@angular/core';
import { MatRipple } from '@angular/material/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  compareBudgetPeriods,
  CURRENCY_METADATA,
  type SupportedCurrency,
} from 'pulpe-shared';
import { Amount, formatAmountNumber } from '@ui/amount/amount';
import { type CalendarMonth } from './calendar-types';

type BackgroundStyle = 'positive' | 'negative' | 'neutral' | 'empty';
type StatusColor = 'positive' | 'negative' | 'neutral';

interface MonthTileViewModel {
  isPast: boolean;
  isCurrent: boolean;
  hasContent: boolean;
  monthName: string;
  amount: number;
  formattedAmount: string;
  isDeficit: boolean;
  period: string | undefined;
  ariaLabel: string;
  backgroundStyle: BackgroundStyle;
  statusColor: StatusColor;
}

@Component({
  selector: 'pulpe-month-tile',
  imports: [Amount, MatIconModule, TranslocoPipe],
  hostDirectives: [MatRipple],
  host: {
    class: 'block h-full',
    '[class]': 'hostClasses()',
    '[attr.data-current-month]': 'isCurrentMonth() || null',
    '[attr.data-testid]': "'month-tile-' + month().month",
    '[attr.aria-label]': 'vm().ariaLabel',
    '(click)': 'tileClick.emit(month())',
    '(keydown.enter)': 'tileClick.emit(month())',
    '(keydown.space)': 'tileClick.emit(month()); $event.preventDefault()',
    tabindex: '0',
    role: 'button',
  },
  template: `
    <!-- Header -->
    <div class="flex flex-col gap-1 px-4 pt-4 pb-2">
      @if (vm().isCurrent) {
        <span
          class="self-start text-label-small px-2 py-0.5 rounded-full bg-primary text-on-primary"
        >
          {{ 'monthTile.current' | transloco }}
        </span>
      }
      <div class="flex items-center gap-2">
        @if (vm().hasContent) {
          <span
            class="w-2.5 h-2.5 rounded-full shrink-0"
            [class.bg-financial-savings]="vm().statusColor === 'positive'"
            [class.bg-error]="vm().statusColor === 'negative'"
            [class.bg-outline-variant]="vm().statusColor === 'neutral'"
          ></span>
        }
        <span class="text-title-medium font-medium capitalize truncate">
          {{ vm().monthName }}
        </span>
      </div>
    </div>

    <!-- Content -->
    <div class="flex-1 flex flex-col items-center justify-center px-4 pb-4">
      @if (vm().hasContent) {
        <div class="text-center space-y-1">
          <p class="text-label-small text-on-surface-variant uppercase">
            {{
              (vm().isDeficit ? 'monthTile.deficit' : 'monthTile.available')
                | transloco
            }}
          </p>
          <div class="flex items-baseline justify-center gap-1">
            <span
              class="text-headline-medium md:text-display-small font-bold tracking-tight tabular-nums ph-no-capture"
              [class.text-financial-savings]="vm().statusColor === 'positive'"
              [class.text-error]="vm().statusColor === 'negative'"
              [class.text-on-surface]="vm().statusColor === 'neutral'"
            >
              <pulpe-amount [value]="vm().amount" [currency]="currency()" />
            </span>
          </div>
          @if (vm().period) {
            <p class="text-label-small text-on-surface-variant mt-2">
              {{ vm().period }}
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
  readonly currency = input<SupportedCurrency>('CHF');
  readonly currentDate = input<{ month: number; year: number }>();
  readonly isCurrentMonth = input<boolean>(false);
  readonly tileClick = output<CalendarMonth>();

  protected readonly vm = computed<MonthTileViewModel>(() => {
    const month = this.month();
    const isCurrent = this.isCurrentMonth();
    const currentDate = this.currentDate();
    const status = month.status ?? 'neutral';
    const isDeficit = status === 'negative';
    const amount = Math.abs(month.value ?? 0);
    const formattedAmount = this.#formatAmount(amount);

    return {
      isPast:
        !isCurrent &&
        currentDate !== undefined &&
        compareBudgetPeriods(month, currentDate) < 0,
      isCurrent,
      hasContent: month.hasContent,
      monthName: month.displayName.split(' ')[0],
      amount,
      formattedAmount,
      isDeficit,
      period: month.period,
      ariaLabel: month.hasContent
        ? isDeficit
          ? `${month.displayName}, ${this.#transloco.translate('monthTile.deficit')} ${formattedAmount} ${this.currency()}`
          : `${month.displayName}, ${formattedAmount} ${this.currency()} ${this.#transloco.translate('monthTile.availableSuffixAriaLabel')}`
        : `${month.displayName}, ${this.#transloco.translate('monthTile.createBudgetAriaLabel')}`,
      backgroundStyle: month.hasContent ? status : 'empty',
      statusColor: status,
    };
  });

  protected readonly hostClasses = computed(() => {
    const vm = this.vm();
    // Past months sit back through a calmer surface, never through opacity,
    // which would drop their text under AA contrast.
    const style = vm.isPast ? 'empty' : vm.backgroundStyle;
    const classes: Record<string, boolean> = {
      group: true,
      'ring-2': vm.isCurrent,
      'ring-primary': vm.isCurrent && vm.backgroundStyle !== 'negative',
      'ring-error': vm.isCurrent && vm.backgroundStyle === 'negative',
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
    return classes;
  });

  // Read aloud with the ISO code, so the number is formatted apart from the symbol.
  #formatAmount(amount: number): string {
    return formatAmountNumber(
      amount,
      CURRENCY_METADATA[this.currency()].numberLocale,
    );
  }
}

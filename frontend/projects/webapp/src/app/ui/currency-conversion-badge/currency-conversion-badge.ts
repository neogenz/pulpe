import { Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { formatAmount, type SupportedCurrency } from 'pulpe-shared';
import { formatRateDate } from './format-rate-date';

@Component({
  selector: 'pulpe-currency-conversion-badge',
  imports: [MatIconModule, MatTooltipModule, TranslocoPipe],
  template: `
    @if (formattedFallbackDate(); as date) {
      <span
        class="badge badge-fallback"
        [matTooltip]="'currency.fallbackTooltip' | transloco"
        matTooltipClass="whitespace-pre-line"
        matTooltipTouchGestures="on"
        [attr.aria-label]="
          'currency.rateFromDateAriaLabel' | transloco: { date }
        "
        role="note"
        tabindex="0"
        data-testid="currency-conversion-badge-fallback"
      >
        <mat-icon class="!text-sm !w-4 !h-4 leading-none">cloud_off</mat-icon>
        <span>{{ 'currency.rateFromDate' | transloco: { date } }}</span>
      </span>
    } @else if (formattedOriginalAmount(); as amount) {
      <span
        class="badge badge-historical"
        [matTooltip]="tooltipText()"
        matTooltipClass="whitespace-pre-line"
        matTooltipTouchGestures="on"
        [attr.aria-label]="
          'currency.convertedFromAriaLabel' | transloco: { amount }
        "
        role="note"
        tabindex="0"
      >
        <mat-icon class="!text-sm !w-4 !h-4 leading-none"
          >currency_exchange</mat-icon
        >
        <span class="ph-no-capture">{{
          'currency.convertedFromInline' | transloco: { amount }
        }}</span>
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      font-size: var(--mat-sys-label-small-size);
      line-height: var(--mat-sys-label-small-line-height);
      cursor: help;
      vertical-align: middle;
    }

    .badge-historical {
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
    }

    .badge-fallback {
      background: var(--pulpe-amber-container);
      color: var(--pulpe-amber-on-container);
    }
  `,
})
export class CurrencyConversionBadge {
  // Le libellé autour de la date vient du catalogue, la date elle-même suit la
  // langue de l'interface. Une locale figée ici afficherait « Kurs vom 12 janv. »
  // à un utilisateur allemand, sans que rien n'échoue.
  readonly #locale = inject(LOCALE_ID);

  readonly originalAmount = input<number | null | undefined>(null);
  readonly originalCurrency = input<SupportedCurrency | null | undefined>(null);
  readonly tooltipText = input<string>('');

  /**
   * Fallback mode — set when the live FX fetch failed and the UI is
   * displaying the last cached rate. Pass the ISO date (YYYY-MM-DD) of
   * the cached rate; the badge renders it as a short day/month in the
   * interface language.
   */
  readonly fallbackDate = input<string | null | undefined>(null);

  protected readonly formattedFallbackDate = computed(() =>
    formatRateDate(this.fallbackDate(), this.#locale),
  );

  protected readonly formattedOriginalAmount = computed(() => {
    const amount = this.originalAmount();
    const currency = this.originalCurrency();
    if (amount == null || currency == null) return '';
    return formatAmount(amount, currency);
  });
}

import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe } from '@jsverse/transloco';
import { FormField, form, max, min, required } from '@angular/forms/signals';
import { CurrencyConverterService, type FetchRateResult } from '@core/currency';
import { Amount } from '@ui/amount/amount';
import { CurrencyConversionBadge } from '@ui/currency-conversion-badge';
import type { SupportedCurrency } from 'pulpe-shared';
import { CURRENCY_METADATA } from 'pulpe-shared';

const CONVERTER_AMOUNT_MAX = 100_000_000;

/** Montant saisi dans le convertisseur (Signal Forms). */
interface ConverterAmountModel {
  amount: number | null;
}

/**
 * Convertisseur de devises (paramètres).
 */
@Component({
  selector: 'pulpe-currency-converter-widget',
  host: {
    class: 'block',
  },
  imports: [
    Amount,
    CurrencyConversionBadge,
    DecimalPipe,
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
  ],
  template: `
    <div
      class="rounded-2xl bg-surface-container/50 p-5 border border-outline-variant space-y-4"
      data-testid="currency-converter"
    >
      <div class="flex items-center gap-3">
        <mat-icon class="text-on-surface-variant">currency_exchange</mat-icon>
        <span class="text-title-small font-medium">{{
          'settings.converterTitle' | transloco
        }}</span>
      </div>

      <div
        class="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-3"
      >
        <div class="min-w-0 w-full">
          <mat-form-field
            appearance="outline"
            subscriptSizing="dynamic"
            class="w-full"
          >
            <mat-label>{{
              'settings.converterAmountLabel' | transloco
            }}</mat-label>
            <input
              matInput
              type="number"
              inputmode="decimal"
              [formField]="converterForm.amount"
              [errorStateMatcher]="converterAmountErrorMatcher"
              step="0.01"
              class="tabular-nums"
              data-testid="converter-amount-input"
            />
            <span matTextSuffix>{{ converterBaseSymbol() }}</span>
            @if (amountErroredKind() === 'max') {
              <mat-error data-testid="converter-amount-max-error">
                {{
                  'settings.converterAmountMaxError'
                    | transloco: { max: converterAmountMax }
                }}
              </mat-error>
            } @else if (amountErroredKind() === 'min') {
              <mat-error data-testid="converter-amount-min-error">
                {{ 'settings.converterAmountMinError' | transloco }}
              </mat-error>
            } @else if (amountErroredKind() === 'required') {
              <mat-error data-testid="converter-amount-required-error">
                {{ 'settings.converterAmountRequiredError' | transloco }}
              </mat-error>
            }
          </mat-form-field>
        </div>

        <div class="flex items-center justify-center shrink-0">
          <button
            matIconButton
            type="button"
            (click)="swapConverterDirection()"
            [attr.aria-label]="'settings.swapConversionAriaLabel' | transloco"
            data-testid="converter-swap-button"
          >
            <mat-icon class="!m-0 !block">swap_horiz</mat-icon>
          </button>
        </div>

        <div class="flex min-w-0 w-full items-center">
          <div
            class="min-w-0 w-full overflow-x-auto rounded-xl bg-surface-container-low p-3 text-center ph-no-capture"
          >
            @if (conversionResource.isLoading()) {
              <mat-progress-spinner
                mode="indeterminate"
                [diameter]="20"
                class="mx-auto"
              />
            } @else if (conversionResource.error()) {
              <p
                role="alert"
                class="text-body-small text-error px-1"
                data-testid="converter-rate-error"
              >
                {{ 'settings.converterRateFetchError' | transloco }}
              </p>
            } @else if (convertedAmount() !== null) {
              <p
                class="text-title-medium font-bold text-on-surface min-w-0 whitespace-nowrap tabular-nums"
                data-testid="converter-result"
              >
                <pulpe-amount
                  [value]="convertedAmount()"
                  [currency]="converterTarget()"
                />
              </p>
            }
          </div>
        </div>
      </div>

      @if (fallbackDate() !== null) {
        <div class="flex justify-center">
          <pulpe-currency-conversion-badge [fallbackDate]="fallbackDate()" />
        </div>
      }

      @if (rateForInfo() !== null) {
        <p
          class="text-body-small text-on-surface-variant text-center"
          data-testid="converter-rate-info"
        >
          {{
            'settings.converterRateInfo'
              | transloco
                : {
                    base: converterBase(),
                    rate: (rateForInfo()! | number: '1.3-3' : rateLocale()),
                    target: converterTarget(),
                  }
          }}
        </p>
      }
    </div>
  `,
})
export class CurrencyConverterWidget {
  /**
   * Taux via `resource()` ; le chargement HTTP réel et le cache SWR sont dans
   * {@link CurrencyConverterService#fetchRate} (DataCache ngx-ziflux).
   */
  readonly #currencyConverter = inject(CurrencyConverterService);
  /** Plafond de saisie du montant dans le convertisseur. */
  readonly converterAmountMax = CONVERTER_AMOUNT_MAX;

  /** Devise persistée (store). */
  readonly savedCurrency = input.required<SupportedCurrency>();
  /** Devise sélectionnée dans l’UI (brouillon). */
  readonly draftCurrency = input.required<SupportedCurrency>();

  readonly #amountModel = signal<ConverterAmountModel>({ amount: 100 });
  readonly converterForm = form(this.#amountModel, (path) => {
    required(path.amount);
    min(path.amount, 0);
    max(path.amount, CONVERTER_AMOUNT_MAX);
  });

  /**
   * Default Material matcher waits for touched/dirty; the converter should surface
   * signal-form errors as soon as the value is invalid.
   */
  protected readonly converterAmountErrorMatcher: ErrorStateMatcher = {
    isErrorState: () => this.converterForm.amount().invalid(),
  };

  protected readonly amountErroredKind = computed(() => {
    const errors = this.converterForm.amount().errors();
    if (!errors.length) return null;
    // Built-in rules emit subclasses with string `kind` ('max' | 'min' | 'required', …).
    if (errors.some((e) => e.kind === 'max')) return 'max' as const;
    if (errors.some((e) => e.kind === 'min')) return 'min' as const;
    if (errors.some((e) => e.kind === 'required')) return 'required' as const;
    return null;
  });

  protected readonly isConverterReversed = signal(false);

  protected readonly converterBase = computed(() =>
    this.isConverterReversed() ? this.draftCurrency() : this.savedCurrency(),
  );
  protected readonly converterTarget = computed(() =>
    this.isConverterReversed() ? this.savedCurrency() : this.draftCurrency(),
  );
  protected readonly converterBaseSymbol = computed(
    () => CURRENCY_METADATA[this.converterBase()].symbol,
  );
  // The rate is "1 <base> = X <target>", so format X with the base currency's
  // numberLocale — same convention as the conversion tooltip (format-conversion),
  // which keys off the source/base currency. Keeps the rate's decimal separator
  // consistent across the converter widget and the transaction tooltip.
  protected readonly rateLocale = computed(
    () => CURRENCY_METADATA[this.converterBase()].numberLocale,
  );

  protected readonly conversionResource = resource({
    params: () => ({
      base: this.converterBase(),
      target: this.converterTarget(),
    }),
    loader: async ({ params }): Promise<FetchRateResult | null> => {
      if (params.base === params.target) return null;
      return await this.#currencyConverter.fetchRate(
        params.base,
        params.target,
      );
    },
  });

  /** Résultat du fetch courant, ou `null` si indisponible (loading/error/no-pair). */
  readonly #fetchResult = computed<FetchRateResult | null>(() => {
    const r = this.conversionResource;
    if (r.error() || r.isLoading() || !r.hasValue()) return null;
    return r.value();
  });

  /** Taux affiché sous le widget ; évite de lire `value()` quand la resource est en erreur. */
  protected readonly rateForInfo = computed(() => {
    return this.#fetchResult()?.rate ?? null;
  });

  /** Date de référence à afficher dans le badge fallback (null quand le fetch live a réussi). */
  protected readonly fallbackDate = computed(() => {
    const result = this.#fetchResult();
    if (!result?.fromFallback) return null;
    return result.cachedDate ?? null;
  });

  protected readonly convertedAmount = computed(() => {
    const result = this.#fetchResult();
    if (result == null) return null;
    const field = this.converterForm.amount();
    if (field.invalid()) return null;
    const amount = field.value();
    if (amount === null || Number.isNaN(amount)) return null;
    return this.#currencyConverter.convert(amount, result.rate);
  });

  swapConverterDirection(): void {
    this.isConverterReversed.update((v) => !v);
  }
}

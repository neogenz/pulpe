import { inject, Service, type WritableSignal } from '@angular/core';
import { type FieldTree, submit } from '@angular/forms/signals';
import { TranslocoService } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';

import { Logger } from '@core/logging/logger';
import { Toasts } from '@core/toasts/toasts';
import { UserSettingsStore } from '@core/user-settings';
import { CurrencyConverterService } from '../conversion/currency-converter.service';
import type {
  CurrencyConversionResult,
  CurrencyMetadata,
} from '../conversion/currency.types';
import type { AmountFormSlice } from './amount-form.types';

/** Makes the request from the amount in the base currency; `fx` is null when nothing was converted. */
type BuildRequest<TRequest> = (
  amount: number,
  fx: CurrencyMetadata | null,
) => TRequest;

@Service()
export class AmountFormSubmitter {
  readonly #converter = inject(CurrencyConverterService);
  readonly #baseCurrency = inject(UserSettingsStore).currency;
  readonly #logger = inject(Logger);
  readonly #toasts = inject(Toasts);
  readonly #transloco = inject(TranslocoService);

  /** Does nothing while the same form is already being sent, or when it is invalid. */
  async submit<TModel, TRequest extends object>({
    form,
    money,
    conversionError,
    build,
    onSuccess,
  }: {
    readonly form: FieldTree<TModel>;
    readonly money: AmountFormSlice;
    readonly conversionError: WritableSignal<boolean>;
    readonly build: BuildRequest<TRequest>;
    readonly onSuccess: (request: TRequest) => void;
  }): Promise<void> {
    conversionError.set(false);
    await submit(form, async () => {
      if (money.amount === null) return;
      const request = await this.convert(
        money.amount,
        money.inputCurrency,
        build,
      );
      if (request) onSuccess(request);
      else conversionError.set(true);
    });
  }

  /** The built request, or null when there is no rate to convert with: the caller says so on screen. */
  async convert<TRequest extends object>(
    amount: number,
    inputCurrency: SupportedCurrency,
    build: BuildRequest<TRequest>,
  ): Promise<TRequest | null> {
    const targetCurrency = this.#baseCurrency();
    let conversion: CurrencyConversionResult;
    try {
      conversion = await this.#converter.convertWithMetadata(
        amount,
        inputCurrency,
        targetCurrency,
      );
    } catch (error: unknown) {
      this.#logger.error('Currency conversion failed', error);
      return null;
    }

    const { convertedAmount, metadata, fromFallback, cachedDate } = conversion;
    if (fromFallback) {
      this.#logger.warn('Currency conversion used stale fallback rate', {
        cachedDate,
        inputCurrency,
        targetCurrency,
      });
    }

    let request: TRequest;
    try {
      request = build(convertedAmount, metadata);
    } catch (error: unknown) {
      this.#logger.error(
        'Form submit build failed after successful conversion',
        error,
      );
      return null;
    }

    if (fromFallback && cachedDate) {
      this.#toasts.show(
        this.#transloco.translate('common.staleFxRate', { date: cachedDate }),
      );
    }
    return request;
  }
}

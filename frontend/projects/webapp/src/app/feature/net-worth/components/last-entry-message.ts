import { inject, LOCALE_ID } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import type { Asset } from 'pulpe-shared';
import { formatAppCurrency } from '@core/currency';
import { formatEntryDate } from '@core/date/entry-date';

/** « Ta dernière saisie : 5’000 CHF, le 1er novembre ». */
export function injectLastEntryMessage(): (asset: Asset) => string {
  const transloco = inject(TranslocoService);
  const locale = inject(LOCALE_ID);

  // The entry keeps its own sign: checked lines may have moved the value past
  // zero since.
  return ({ recordedValue, currency, latestRecordedAt }) =>
    transloco.translate('netWorth.value.lastValue', {
      amount: `${recordedValue < 0 ? '−' : ''}${formatAppCurrency(Math.abs(recordedValue), currency)}`,
      date: formatEntryDate(latestRecordedAt, locale),
    });
}

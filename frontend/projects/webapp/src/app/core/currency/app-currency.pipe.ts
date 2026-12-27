import { Pipe, type PipeTransform } from '@angular/core';

import { formatAmount, type SupportedCurrency } from 'pulpe-shared';

/** `formatAmount` for a template, where a value may be missing or a string. */
@Pipe({
  name: 'appCurrency',
})
export class AppCurrencyPipe implements PipeTransform {
  transform(
    value: number | string | null | undefined,
    currency: SupportedCurrency,
  ): string | null {
    if (value == null || value === '') return null;
    const amount = typeof value === 'string' ? Number(value) : value;
    if (Number.isNaN(amount)) return null;
    return formatAmount(amount, currency);
  }
}

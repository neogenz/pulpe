import { describe, expect, it } from 'vitest';
import type { SupportedCurrency } from 'pulpe-shared';
import { AppCurrencyPipe } from './app-currency.pipe';

describe('AppCurrencyPipe', () => {
  const pipe = new AppCurrencyPipe();

  it.each<[number | string, SupportedCurrency, string]>([
    [1234.56, 'CHF', '1’234.56 CHF'],
    [1234, 'CHF', '1’234 CHF'],
    [12.5, 'CHF', '12.50 CHF'],
    [112.22999999999999, 'CHF', '112.23 CHF'],
    [0, 'CHF', '0 CHF'],
    ['42.5', 'CHF', '42.50 CHF'],
    [1234.56, 'EUR', '1\u202f234,56 €'],
    [100, 'EUR', '100 €'],
  ])('writes %s %s as %s', (value, currency, expected) => {
    expect(pipe.transform(value, currency)).toBe(expected);
  });

  it.each([null, undefined, '', 'abc'])('writes nothing for %j', (value) => {
    expect(pipe.transform(value, 'CHF')).toBeNull();
  });
});

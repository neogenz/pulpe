import { describe, expect, it } from 'vitest';
import type { SupportedCurrency } from '../schemas.js';
import { formatAmount, formatAmountNumber } from './currency-format.js';

describe('formatAmountNumber', () => {
  it.each<[number, SupportedCurrency, string]>([
    [1234, 'CHF', '1’234'],
    [1234.5, 'CHF', '1’234.50'],
    [-1234567.89, 'CHF', '-1’234’567.89'],
    [112.22999999999999, 'CHF', '112.23'],
    [1234, 'EUR', '1\u202f234'],
    [-1234567.89, 'EUR', '-1\u202f234\u202f567,89'],
  ])('writes %s %s as %s', (value, currency, expected) => {
    expect(formatAmountNumber(value, currency)).toBe(expected);
  });

  it.each([0, -0, 0.3 - 0.1 - 0.2, -0.004])(
    'writes %s without cents nor sign',
    (value) => {
      expect(formatAmountNumber(value, 'CHF')).toBe('0');
    },
  );
});

describe('formatAmount', () => {
  it('puts the symbol last, or the ISO code for a screen reader', () => {
    expect(formatAmount(1234.56, 'EUR')).toBe('1\u202f234,56 €');
    expect(formatAmount(1234.56, 'EUR', 'code')).toBe('1\u202f234,56 EUR');
    expect(formatAmount(50, 'CHF')).toBe('50 CHF');
  });
});

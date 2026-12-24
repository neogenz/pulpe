import { describe, expect, it, jest } from 'bun:test';
import { accountCurrency } from './account-currency';

describe('accountCurrency', () => {
  it.each([
    ['EUR', 'EUR', 0],
    ['CHF', 'CHF', 0],
    [undefined, 'CHF', 0],
    ['USD', 'CHF', 1],
    [null, 'CHF', 1],
  ])('reads %p as %s with %i warning', (raw, expected, warnings) => {
    const warn = jest.fn();

    expect(accountCurrency(raw, { warn })).toBe(expected as 'CHF' | 'EUR');
    expect(warn).toHaveBeenCalledTimes(warnings);
  });
});

import { describe, expect, it } from 'bun:test';
import { ResolveCurrencyUseCase } from './resolve-currency.use-case';
import type { InfoLogger } from '@common/logger';
import type { CurrencyService } from '@modules/currency/currency.service';

function harness(rate = 0.94) {
  const asked: string[] = [];
  const currency = {
    getRate: async (base: string, target: string) => {
      asked.push(`${base}->${target}`);
      return { base, target, rate, date: '2026-08-23' };
    },
  } as unknown as CurrencyService;
  return {
    useCase: new ResolveCurrencyUseCase(currency, {
      warn: () => {},
    } as unknown as InfoLogger),
    asked,
  };
}

describe('ResolveCurrencyUseCase', () => {
  it('marks an unnamed currency as the account currency to clear old conversion metadata', async () => {
    const { useCase, asked } = harness();
    expect(await useCase.execute(42, undefined, { currency: 'CHF' })).toEqual({
      amount: 42,
      targetCurrency: 'CHF',
    });
    expect(asked).toEqual([]);
  });

  it('marks the explicit account currency to clear old conversion metadata', async () => {
    const { useCase, asked } = harness();
    expect(await useCase.execute(42, 'CHF', { currency: 'CHF' })).toEqual({
      amount: 42,
      targetCurrency: 'CHF',
    });
    expect(asked).toEqual([]);
  });

  it('converts another supported currency and keeps the whole quadruplet', async () => {
    const { useCase, asked } = harness(0.94);
    expect(await useCase.execute(42, 'EUR', { currency: 'CHF' })).toEqual({
      amount: 39.48,
      originalAmount: 42,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.94,
    });
    expect(asked).toEqual(['EUR->CHF']);
  });
});

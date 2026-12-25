import { describe, expect, it } from 'vitest';
import { budgetLineSpreadCreateSchema } from '../schemas.js';
import { refusals } from './test-helpers.js';

const january = { year: 2026, month: 1 };
const february = { year: 2026, month: 2 };
const perMonth = {
  name: 'Prime assurance',
  kind: 'expense',
  mode: 'perMonth',
  perMonthAmount: 100,
  months: [january],
};
const total = {
  name: 'Voyage',
  kind: 'expense',
  mode: 'total',
  totalAmount: 4000,
  months: [january],
};
const fx = {
  originalCurrency: 'EUR',
  targetCurrency: 'CHF',
  exchangeRate: 0.96,
};
const { perMonthAmount: _perMonth, ...perMonthWithoutAmount } = perMonth;
const { totalAmount: _total, ...totalWithoutAmount } = total;

const MIXED_MODES = expect.stringContaining(
  'custom Champs de montant incompatibles avec le mode choisi',
);
const FX_REFUSED = expect.stringContaining(
  'custom Métadonnées de change incohérentes',
);

describe('budgetLineSpreadCreateSchema', () => {
  it.each([
    ['one amount per month', { ...perMonth, months: [january, february] }],
    [
      'one amount per month in the display currency',
      { ...perMonth, targetCurrency: 'CHF' },
    ],
    [
      'one converted amount per month',
      { ...perMonth, ...fx, perMonthOriginalAmount: 100 },
    ],
    ['a total', { ...total, months: [january, february] }],
    ['a total in the display currency', { ...total, targetCurrency: 'CHF' }],
    ['a converted total', { ...total, ...fx, totalOriginalAmount: 4200 }],
    [
      'an unlinked saving',
      { ...perMonth, kind: 'saving', savingsGoalId: null },
    ],
    [
      'the idempotency key of the client',
      { ...perMonth, spreadGroupId: 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d' },
    ],
  ])('accepts %s', (_case, payload) => {
    expect(refusals(budgetLineSpreadCreateSchema, payload)).toEqual([]);
  });

  it('keeps the link to a savings goal', () => {
    const savingsGoalId = '550e8400-e29b-41d4-a716-446655440000';

    expect(
      budgetLineSpreadCreateSchema.parse({
        ...perMonth,
        kind: 'saving',
        savingsGoalId,
      }).savingsGoalId,
    ).toBe(savingsGoalId);
  });

  it.each([
    [
      'no amount per month',
      perMonthWithoutAmount,
      'custom perMonthAmount est requis en mode perMonth.',
    ],
    [
      'no total',
      totalWithoutAmount,
      'custom totalAmount est requis en mode total.',
    ],
    [
      'an amount per month and a total',
      { ...total, perMonthAmount: 500 },
      MIXED_MODES,
    ],
    [
      'a total and an amount per month',
      { ...perMonth, totalAmount: 4000 },
      MIXED_MODES,
    ],
    [
      'an original total next to converted amounts per month',
      {
        ...perMonth,
        ...fx,
        perMonthOriginalAmount: 100,
        totalOriginalAmount: 100,
      },
      MIXED_MODES,
    ],
    [
      'an original amount per month next to a converted total',
      {
        ...total,
        ...fx,
        totalOriginalAmount: 4200,
        perMonthOriginalAmount: 100,
      },
      MIXED_MODES,
    ],
    [
      'an original currency without a rate',
      { ...perMonth, originalCurrency: 'EUR' },
      FX_REFUSED,
    ],
    [
      'a rate without the original amount per month',
      { ...perMonth, ...fx },
      FX_REFUSED,
    ],
    ['a rate without the original total', { ...total, ...fx }, FX_REFUSED],
    [
      'an original amount without a rate',
      { ...perMonth, perMonthOriginalAmount: 100 },
      FX_REFUSED,
    ],
    [
      'a conversion to the same currency',
      {
        ...perMonth,
        ...fx,
        originalCurrency: 'CHF',
        exchangeRate: 1,
        perMonthOriginalAmount: 100,
      },
      FX_REFUSED,
    ],
    ['an unknown mode', { ...total, mode: 'whole' }, 'mode invalid_value'],
    ['an income', { ...perMonth, kind: 'income' }, 'kind invalid_value'],
    ['no month', { ...perMonth, months: [] }, 'months too_small'],
    [
      'the same month twice',
      { ...perMonth, months: [january, january] },
      'months custom Chaque mois cible ne peut apparaître qu’une fois.',
    ],
    [
      'more than 36 months',
      {
        ...perMonth,
        months: Array.from({ length: 37 }, (_, index) => ({
          year: 2026 + Math.floor(index / 12),
          month: (index % 12) + 1,
        })),
      },
      'months too_big',
    ],
    [
      'an unknown key',
      { ...perMonth, tranches: [{ ...january, amount: 100 }] },
      'unrecognized_keys tranches',
    ],
    [
      'an idempotency key that is no uuid',
      { ...perMonth, spreadGroupId: 'not-a-uuid' },
      'spreadGroupId invalid_format',
    ],
  ])('refuses %s', (_case, payload, reason) => {
    expect(refusals(budgetLineSpreadCreateSchema, payload)).toEqual([reason]);
  });
});

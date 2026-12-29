import { describe, it, expect } from 'vitest';
import {
  earlierSeparatedMovementsResponseSchema,
  reconciliationContextSchema,
  updateReconciliationStateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

describe('updateReconciliationStateSchema', () => {
  it.each([
    { startingAmount: 3100 },
    { startingAmount: -50.5 },
    { startingAmount: 999_999_999.99 },
    { startingAmount: -999_999_999.99 },
    { completed: true },
    { startingAmount: 0, completed: true },
  ])('should accept %j', (body) => {
    expect(updateReconciliationStateSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['empty', {}, 'custom Au moins un champ à modifier est requis.'],
    ['unknown key', { startingAmount: 1, extra: 1 }, 'unrecognized_keys extra'],
    ['text amount', { startingAmount: 'abc' }, 'startingAmount invalid_type'],
    ['NaN', { startingAmount: Number.NaN }, 'startingAmount invalid_type'],
    [
      'Infinity',
      { startingAmount: Number.POSITIVE_INFINITY },
      'startingAmount invalid_type',
    ],
    [
      'above nine digits',
      { startingAmount: 1_000_000_000 },
      'startingAmount too_big',
    ],
    [
      'below -nine digits',
      { startingAmount: -1_000_000_000 },
      'startingAmount too_small',
    ],
    ['1e308', { startingAmount: 1e308 }, 'startingAmount too_big'],
    ['completed false', { completed: false }, 'completed invalid_value'],
  ])('should reject %s', (_name, body, reason) => {
    expect(refusals(updateReconciliationStateSchema, body)).toEqual([reason]);
  });
});

describe('reconciliationContextSchema', () => {
  it('should accept the empty context of a new user', () => {
    const result = reconciliationContextSchema.safeParse({
      startingAmount: 0,
      hasCompletedComparison: false,
      priorCorrection: 0,
      priorItems: [],
    });

    expect(result.success).toBe(true);
  });

  it('should reject a context that still carries a previous month', () => {
    expect(
      refusals(reconciliationContextSchema, {
        startingAmount: 0,
        hasCompletedComparison: false,
        priorCorrection: -20,
        priorItems: [
          {
            id: '550e8400-e29b-41d4-a716-446655440001',
            source: 'transaction',
            budgetId: '550e8400-e29b-41d4-a716-446655440002',
            name: 'Pharmacie',
            amount: 20,
            kind: 'expense',
            monthsAgo: 1,
            effect: -20,
          },
        ],
      }),
    ).toEqual(['priorCorrection invalid_value', 'priorItems too_big']);
  });
});

describe('earlierSeparatedMovementsResponseSchema', () => {
  const response = (month: number) => ({
    success: true,
    data: [
      {
        budgetId: '550e8400-e29b-41d4-a716-446655440002',
        month,
        year: 2026,
        separatedAccounts: [
          {
            accountId: '550e8400-e29b-41d4-a716-446655440003',
            accountName: 'Chantier Dupont',
            budgetLines: [],
            transactions: [],
          },
        ],
      },
    ],
  });

  it('should read an earlier month with one separated account', () => {
    expect(
      earlierSeparatedMovementsResponseSchema.safeParse(response(10)).success,
    ).toBe(true);
  });

  it('should refuse a month outside 1 to 12', () => {
    expect(
      refusals(earlierSeparatedMovementsResponseSchema, response(13)),
    ).toEqual(['data.0.month too_big']);
  });
});

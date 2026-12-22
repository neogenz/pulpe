import { describe, it, expect } from 'vitest';
import {
  earlierSeparatedMovementsResponseSchema,
  reconciliationContextSchema,
  updateReconciliationStateSchema,
} from '../schemas.js';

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
    ['empty', {}],
    ['unknown key', { startingAmount: 1, extra: 1 }],
    ['text amount', { startingAmount: 'abc' }],
    ['NaN', { startingAmount: Number.NaN }],
    ['Infinity', { startingAmount: Number.POSITIVE_INFINITY }],
    ['above nine digits', { startingAmount: 1_000_000_000 }],
    ['below -nine digits', { startingAmount: -1_000_000_000 }],
    ['1e308', { startingAmount: 1e308 }],
    ['completed false', { completed: false }],
  ])('should reject %s', (_name, body) => {
    expect(updateReconciliationStateSchema.safeParse(body).success).toBe(false);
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
    const result = reconciliationContextSchema.safeParse({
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
    });

    expect(result.success).toBe(false);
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
      earlierSeparatedMovementsResponseSchema.safeParse(response(13)).success,
    ).toBe(false);
  });
});

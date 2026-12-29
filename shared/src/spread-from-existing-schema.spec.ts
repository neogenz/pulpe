import { describe, expect, it } from 'vitest';
import {
  budgetLineSpreadFromLineCreateSchema,
  transactionSpreadFromTxnCreateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const buildPeriods = (count: number): { year: number; month: number }[] =>
  Array.from({ length: count }, (_, index) => ({
    year: 2026 + Math.floor(index / 12),
    month: (index % 12) + 1,
  }));

describe.each([
  [
    'budgetLineSpreadFromLineCreateSchema',
    budgetLineSpreadFromLineCreateSchema,
  ],
  [
    'transactionSpreadFromTxnCreateSchema',
    transactionSpreadFromTxnCreateSchema,
  ],
] as const)('%s', (_name, schema) => {
  it('accepts the minimum window of 2 periods', () => {
    const result = schema.safeParse({ periods: buildPeriods(2) });
    expect(result.success).toBe(true);
  });

  it('accepts the maximum window of 36 periods', () => {
    const result = schema.safeParse({ periods: buildPeriods(36) });
    expect(result.success).toBe(true);
  });

  it('rejects a single-period window (smoothing on 1 month is a no-op)', () => {
    expect(refusals(schema, { periods: buildPeriods(1) })).toEqual([
      'periods too_small',
    ]);
  });

  it('rejects a window exceeding 36 periods', () => {
    expect(refusals(schema, { periods: buildPeriods(37) })).toEqual([
      'periods too_big',
    ]);
  });

  it('rejects duplicate periods even when the array has the minimum length', () => {
    expect(
      refusals(schema, {
        periods: [
          { year: 2026, month: 1 },
          { year: 2026, month: 1 },
        ],
      }),
    ).toEqual([
      'periods custom Chaque mois cible ne peut apparaître qu’une fois.',
    ]);
  });

  it('rejects unknown keys (strictObject — no client-forged fields)', () => {
    expect(
      refusals(schema, {
        periods: buildPeriods(2),
        spreadGroupId: 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      }),
    ).toEqual(['unrecognized_keys spreadGroupId']);
  });
});

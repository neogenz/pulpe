import { describe, expect, test } from 'vitest';
import {
  budgetLineUpdateSchema,
  templateLineUpdateWithIdSchema,
  savingsGoalUpdateSchema,
  transactionCreateSchema,
  transactionUpdateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const UUID = '00000000-0000-0000-0000-000000000000';

describe('derived write schemas preserve strict inheritance', () => {
  test('budgetLineUpdateSchema rejects unknown field', () => {
    expect(
      refusals(budgetLineUpdateSchema, {
        id: UUID,
        name: 'x',
        unknownField: 'z',
      }),
    ).toEqual(['unrecognized_keys unknownField']);
  });

  test('budgetLineUpdateSchema accepts valid fields', () => {
    const result = budgetLineUpdateSchema.safeParse({
      id: UUID,
      name: 'x',
    });

    expect(result.success).toBe(true);
  });

  test('templateLineUpdateWithIdSchema rejects unknown field', () => {
    expect(
      refusals(templateLineUpdateWithIdSchema, {
        id: UUID,
        name: 'x',
        unknownField: 'z',
      }),
    ).toEqual(['unrecognized_keys unknownField']);
  });

  test('templateLineUpdateWithIdSchema accepts valid fields', () => {
    const result = templateLineUpdateWithIdSchema.safeParse({
      id: UUID,
      name: 'x',
    });

    expect(result.success).toBe(true);
  });

  test('savingsGoalUpdateSchema rejects unknown field', () => {
    expect(
      refusals(savingsGoalUpdateSchema, {
        name: 'x',
        unknownField: 'z',
      }),
    ).toEqual(['unrecognized_keys unknownField']);
  });

  test('savingsGoalUpdateSchema accepts valid fields', () => {
    const result = savingsGoalUpdateSchema.safeParse({
      name: 'x',
    });

    expect(result.success).toBe(true);
  });

  test('transactionCreateSchema keeps rejecting unknown fields after the source refinement', () => {
    expect(
      refusals(transactionCreateSchema, {
        budgetId: UUID,
        name: 'x',
        amount: 1,
        kind: 'income',
        unknownField: 'z',
      }),
    ).toEqual(['unrecognized_keys unknownField']);
  });

  test('transactionCreateSchema still exposes its field shape', () => {
    const result = transactionCreateSchema.shape.transactionDate.safeParse(
      '2026-08-02T10:00:00+02:00',
    );

    expect(result.success).toBe(true);
  });

  test('transactionUpdateSchema rejects the immutable source link', () => {
    expect(
      refusals(transactionUpdateSchema, {
        name: 'x',
        sourceSavingsGoalId: UUID,
      }),
    ).toEqual(['unrecognized_keys sourceSavingsGoalId']);
  });
});

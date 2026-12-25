import type { z } from 'zod';
import type { BudgetLine, Transaction } from '../schemas.js';

const ID = '550e8400-e29b-41d4-a716-446655440000';
const NOW = '2026-11-15T10:00:00.000Z';

/** A month line that parses. Give every field that the test reads. */
export const aBudgetLine = (
  overrides: Partial<BudgetLine> = {},
): BudgetLine => ({
  id: ID,
  budgetId: ID,
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  name: 'Loyer',
  amount: 1500,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
  checkedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

/** An operation that parses. Give every field that the test reads. */
export const aTransaction = (
  overrides: Partial<Transaction> = {},
): Transaction => ({
  id: ID,
  budgetId: ID,
  budgetLineId: null,
  accountId: null,
  name: 'Restaurant',
  amount: 80,
  kind: 'expense',
  transactionDate: NOW,
  checkedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

/**
 * Why `schema` refuses `payload`, one entry per issue: its path, its code, then
 * the unknown keys or the message of our own rule. Empty when it is accepted.
 */
export const refusals = (schema: z.ZodType, payload: unknown): string[] =>
  (schema.safeParse(payload).error?.issues ?? []).map((issue) => {
    const detail =
      issue.code === 'unrecognized_keys'
        ? issue.keys.join(', ')
        : issue.code === 'custom'
          ? issue.message
          : '';
    return [issue.path.join('.'), issue.code, detail].filter(Boolean).join(' ');
  });

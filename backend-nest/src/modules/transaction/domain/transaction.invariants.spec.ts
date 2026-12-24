import { describe, it, expect } from 'bun:test';
import { TransactionInvariants } from './transaction.invariants';
import { BusinessException } from '@common/exceptions/business.exception';
import type { TransactionUpdate } from 'pulpe-shared';
import type { SpreadSourceTransaction } from './transaction.entity';

const spreadSourceTransaction = (
  overrides: Partial<SpreadSourceTransaction> = {},
): SpreadSourceTransaction => ({
  id: 'txn-1',
  budgetId: 'budget-1',
  userId: 'user-1',
  budgetLineId: null,
  accountId: null,
  assetId: null,
  month: 3,
  year: 2026,
  name: 'Resto',
  amount: 120,
  kind: 'expense',
  transactionDate: '2026-01-05T00:00:00Z',
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  checkedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('TransactionInvariants', () => {
  describe('validateAmountAndName', () => {
    it.each([
      ['an amount rounded to zero', { amount: 0 }],
      ['a negative amount', { amount: -10 }],
      ['an amount over the maximum', { amount: 1_000_001 }],
      ['a name of spaces, trimmed to an empty string', { name: '' }],
      ['a name of spaces', { name: '   ' }],
    ])('refuses %s', (_label, write) => {
      expect(() => TransactionInvariants.validateAmountAndName(write)).toThrow(
        BusinessException,
      );
    });

    it.each([
      ['a full write', { name: 'Restaurant', amount: 50 }],
      ['a patch that names neither', {}],
    ])('accepts %s', (_label, write) => {
      expect(() =>
        TransactionInvariants.validateAmountAndName(write),
      ).not.toThrow();
    });
  });

  describe('validateSpreadFromTransactionSource', () => {
    it('rejects a zero-amount transaction (clean 400, not a 500 from splitTotalPreserving)', () => {
      expect(() =>
        TransactionInvariants.validateSpreadFromTransactionSource(
          spreadSourceTransaction({ amount: 0 }),
        ),
      ).toThrow(BusinessException);
    });

    it('rejects an allocated transaction', () => {
      expect(() =>
        TransactionInvariants.validateSpreadFromTransactionSource(
          spreadSourceTransaction({ budgetLineId: 'line-1' }),
        ),
      ).toThrow(BusinessException);
    });

    it('accepts a positive free expense transaction', () => {
      expect(() =>
        TransactionInvariants.validateSpreadFromTransactionSource(
          spreadSourceTransaction(),
        ),
      ).not.toThrow();
    });
  });

  describe('validateWithdrawalUpdate', () => {
    it('rejects turning a goal-sourced income into an expense', () => {
      const dto = { kind: 'expense' } as TransactionUpdate;

      expect(() => TransactionInvariants.validateWithdrawalUpdate(dto)).toThrow(
        BusinessException,
      );
    });

    it('rejects turning it into a saving — that would double the contributions', () => {
      const dto = { kind: 'saving' } as TransactionUpdate;

      expect(() => TransactionInvariants.validateWithdrawalUpdate(dto)).toThrow(
        BusinessException,
      );
    });

    it('accepts editing name, amount, date and tags', () => {
      const dto = {
        name: 'Apport cuisine',
        amount: 3500,
        transactionDate: '2026-08-01T10:00:00Z',
        tagIds: [],
      } as TransactionUpdate;

      expect(() =>
        TransactionInvariants.validateWithdrawalUpdate(dto),
      ).not.toThrow();
    });
  });
});

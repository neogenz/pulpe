import { describe, expect, it } from 'bun:test';
import type { TransactionUpdate } from 'pulpe-shared';
import { aTransaction } from '@/test/builders';
import type { SpreadSourceTransaction } from './transaction.entity';
import { TransactionInvariants } from './transaction.invariants';

const refusal = (code: string, details: object) =>
  expect.objectContaining({ code, details });

describe('TransactionInvariants', () => {
  describe('validateAmountAndName', () => {
    const tooLow = refusal('ERR_TRANSACTION_VALIDATION_FAILED', {
      reason: 'Amount must be greater than 0',
    });
    const noName = refusal('ERR_REQUIRED_DATA_MISSING', { fields: ['name'] });

    it.each([
      ['an amount rounded to zero', { amount: 0 }, tooLow],
      ['a negative amount', { amount: -10 }, tooLow],
      [
        'an amount over the maximum',
        { amount: 1_000_001 },
        refusal('ERR_TRANSACTION_VALIDATION_FAILED', {
          reason: 'Amount cannot exceed 1000000',
        }),
      ],
      ['a name trimmed to an empty string', { name: '' }, noName],
      ['a name of spaces', { name: '   ' }, noName],
    ])('refuses %s', (_, write, expected) => {
      expect(() => TransactionInvariants.validateAmountAndName(write)).toThrow(
        expected,
      );
    });

    it.each([
      ['a full write', { name: 'Restaurant', amount: 50 }],
      ['the maximum', { amount: 1_000_000 }],
      ['a patch that names neither', {}],
    ])('accepts %s', (_, write) => {
      TransactionInvariants.validateAmountAndName(write);
    });
  });

  describe('validateSpreadFromTransactionSource', () => {
    const validate = (overrides: Partial<SpreadSourceTransaction>) =>
      TransactionInvariants.validateSpreadFromTransactionSource({
        ...aTransaction(),
        userId: 'user-1',
        month: 3,
        year: 2026,
        ...overrides,
      });

    it.each<[string, Partial<SpreadSourceTransaction>, string]>([
      [
        'a movement of a forecast',
        { budgetLineId: 'line-1' },
        'this transaction is allocated to an envelope; smooth the envelope line instead',
      ],
      [
        'an income',
        { kind: 'income' },
        'income transactions cannot be smoothed',
      ],
      [
        // The split throws a raw error on it, which would answer a 500.
        'an amount of zero',
        { amount: 0 },
        'only a transaction with a positive amount can be smoothed',
      ],
    ])('refuses %s', (_, overrides, reason) => {
      expect(() => validate(overrides)).toThrow(
        refusal('ERR_TRANSACTION_NOT_SPREADABLE', { reason }),
      );
    });

    it('accepts a free expense', () => {
      validate({ kind: 'expense', amount: 120 });
    });
  });

  describe('validateWithdrawalUpdate', () => {
    const keepsItsKind =
      'a savings-goal-sourced income cannot change kind, only a new transaction can';

    it.each<[string, TransactionUpdate, string]>([
      ['a change to an expense', { kind: 'expense' }, keepsItsKind],
      // A saving would count the contribution twice.
      ['a change to a saving', { kind: 'saving' }, keepsItsKind],
      [
        'a counterpart account',
        { assetId: 'asset-1' },
        'a savings-goal withdrawal cannot carry a counterpart account',
      ],
    ])('refuses %s', (_, patch, reason) => {
      expect(() =>
        TransactionInvariants.validateWithdrawalUpdate(patch),
      ).toThrow(
        refusal('ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID', { reason }),
      );
    });

    it('accepts a new name, amount, date and tags', () => {
      TransactionInvariants.validateWithdrawalUpdate({
        name: 'Apport cuisine',
        amount: 3500,
        transactionDate: '2026-08-01T10:00:00Z',
        tagIds: [],
      });
    });
  });

  it('validateKindMatchesLine keeps the kind of the forecast', () => {
    TransactionInvariants.validateKindMatchesLine('expense', 'expense');

    expect(() =>
      TransactionInvariants.validateKindMatchesLine('expense', 'income'),
    ).toThrow(
      refusal('ERR_TRANSACTION_VALIDATION_FAILED', {
        reason:
          'Transaction kind must match budget line kind (expected: expense, got: income)',
        lineKind: 'expense',
      }),
    );
  });
});

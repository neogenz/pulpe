import { describe, expect, it } from 'bun:test';
import { aBudgetLine } from '@/test/builders';
import type { BudgetLine, SpreadSourceLine } from './budget-line.entity';
import { BudgetLineInvariants } from './budget-line.invariants';

const refusal = (code: string, details: object | undefined) =>
  expect.objectContaining({ code, details });

describe('BudgetLineInvariants', () => {
  describe('validateMergedUpdate', () => {
    const validateWithdrawal = (overrides: Partial<BudgetLine>) =>
      BudgetLineInvariants.validateMergedUpdate(
        aBudgetLine({
          kind: 'income',
          recurrence: 'one_off',
          sourceSavingsGoalId: 'goal-1',
          sourceSavingsGoalName: 'Vacances',
          ...overrides,
        }),
      );
    const notAnIncome = 'only an income can be drawn from a savings goal';

    // Chaque état fermé ici est un état où le montant serait compté deux fois
    // ou n'aurait pas de sens comptable.
    it.each<[string, Partial<BudgetLine>, string]>([
      ['an expense', { kind: 'expense' }, notAnIncome],
      ['a saving', { kind: 'saving' }, notAnIncome],
      [
        'a recurring line',
        { recurrence: 'fixed' },
        'a planned withdrawal is one-off, never recurring',
      ],
      [
        'an already-checked line',
        { checkedAt: '2026-08-01T00:00:00.000Z' },
        'a planned withdrawal starts unchecked; it is realized by creating the real income',
      ],
      [
        'a contribution to another goal',
        { savingsGoalId: 'goal-2' },
        'a forecast cannot both feed a savings goal and draw from it',
      ],
    ])('refuses %s as a planned withdrawal', (_, overrides, reason) => {
      expect(() => validateWithdrawal(overrides)).toThrow(
        refusal('ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID', { reason }),
      );
    });

    it('refuses a negative amount and an empty name on any line', () => {
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(aBudgetLine({ amount: -1 })),
      ).toThrow(
        refusal('ERR_BUDGET_LINE_VALIDATION_FAILED', {
          reason: 'Amount must be greater than or equal to 0',
        }),
      );
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(aBudgetLine({ name: '' })),
      ).toThrow(refusal('ERR_REQUIRED_DATA_MISSING', { fields: ['name'] }));
    });

    it('accepts a planned withdrawal, and a recurring income of zero without a source goal', () => {
      validateWithdrawal({ name: 'Retrait voyage', amount: 450 });
      validateWithdrawal({
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
        recurrence: 'fixed',
        amount: 0,
      });
    });
  });

  it('validateTemplateLineIdExists refuses a line without a template', () => {
    BudgetLineInvariants.validateTemplateLineIdExists('template-line-1');

    expect(() =>
      BudgetLineInvariants.validateTemplateLineIdExists(null),
    ).toThrow(
      refusal('ERR_BUDGET_LINE_VALIDATION_FAILED', {
        reason: 'Budget line has no associated template',
      }),
    );
  });

  describe('validateSpreadFromLineSource', () => {
    const validate = (overrides: Partial<SpreadSourceLine>) =>
      BudgetLineInvariants.validateSpreadFromLineSource({
        ...aBudgetLine({ kind: 'expense', recurrence: 'one_off', amount: 300 }),
        month: 3,
        year: 2026,
        ...overrides,
      });

    it.each<[string, Partial<SpreadSourceLine>, string]>([
      [
        'a recurring line',
        { recurrence: 'fixed' },
        'only a one-off (Prévu) line can be smoothed',
      ],
      ['an income', { kind: 'income' }, 'income lines cannot be smoothed'],
      [
        'half of a savings withdrawal',
        { savingsWithdrawalGroupId: 'pair-1' },
        'line belongs to a savings withdrawal pair',
      ],
      [
        // The split throws a raw error on it, which would answer a 500.
        'an amount of zero',
        { amount: 0 },
        'only a line with a positive amount can be smoothed',
      ],
    ])('refuses %s', (_, overrides, reason) => {
      expect(() => validate(overrides)).toThrow(
        refusal('ERR_BUDGET_LINE_NOT_SPREADABLE', { reason }),
      );
    });

    it('refuses a line already spread', () => {
      expect(() => validate({ spreadGroupId: 'group-1' })).toThrow(
        refusal('ERR_BUDGET_LINE_ALREADY_SPREAD', undefined),
      );
    });

    it('accepts a one-off expense', () => {
      validate({});
    });
  });
});

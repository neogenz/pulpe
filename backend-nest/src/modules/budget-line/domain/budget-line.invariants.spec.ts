import { describe, it, expect } from 'bun:test';
import { BudgetLineInvariants } from './budget-line.invariants';
import { BusinessException } from '@common/exceptions/business.exception';
import type { BudgetLine, SpreadSourceLine } from './budget-line.entity';

const spreadSourceLine = (
  overrides: Partial<SpreadSourceLine> = {},
): SpreadSourceLine => ({
  id: 'line-1',
  budgetId: 'budget-1',
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  month: 3,
  year: 2026,
  name: 'Assurance',
  amount: 300,
  kind: 'expense',
  recurrence: 'one_off',
  spreadGroupId: null,
  savingsWithdrawalGroupId: null,
  templateLineId: null,
  isManuallyAdjusted: false,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  checkedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

describe('BudgetLineInvariants', () => {
  describe('validateMergedUpdate', () => {
    const plannedWithdrawal = (overrides: Partial<BudgetLine> = {}) => ({
      id: 'line-1',
      budgetId: 'budget-1',
      templateLineId: null,
      savingsGoalId: null,
      assetId: null,
      tagIds: [],
      spreadGroupId: null,
      savingsWithdrawalGroupId: null,
      sourceSavingsGoalId: 'goal-1',
      sourceSavingsGoalName: 'Vacances',
      name: 'Retrait vacances',
      amount: 500,
      originalAmount: null,
      originalCurrency: null,
      targetCurrency: null,
      exchangeRate: null,
      kind: 'income' as const,
      recurrence: 'one_off' as const,
      accountId: null,
      isManuallyAdjusted: false,
      checkedAt: null,
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
      ...overrides,
    });

    // Chaque état fermé ici est un état où le montant serait compté deux fois
    // ou n'aurait pas de sens comptable.
    it.each<[string, Partial<BudgetLine>]>([
      ['an expense', { kind: 'expense' }],
      ['a saving', { kind: 'saving' }],
      ['a recurring line', { recurrence: 'fixed' }],
      ['an already-checked line', { checkedAt: '2026-08-01T00:00:00.000Z' }],
      ['a contribution to another goal', { savingsGoalId: 'goal-2' }],
      ['a negative amount', { amount: -1 }],
      ['an empty name', { name: '' }],
    ])('should reject %s as a planned withdrawal', (_label, overrides) => {
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(plannedWithdrawal(overrides)),
      ).toThrow(BusinessException);
    });

    it('should leave a recurring income without a source goal alone', () => {
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(
          plannedWithdrawal({
            sourceSavingsGoalId: null,
            sourceSavingsGoalName: null,
            recurrence: 'fixed',
            amount: 0,
          }),
        ),
      ).not.toThrow();
    });

    it('should accept a merged planned withdrawal metadata change', () => {
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(
          plannedWithdrawal({ name: 'Retrait voyage', amount: 450 }),
        ),
      ).not.toThrow();
    });
  });

  describe('validateTemplateLineIdExists', () => {
    it('should throw when templateLineId is null', () => {
      expect(() =>
        BudgetLineInvariants.validateTemplateLineIdExists(null),
      ).toThrow(BusinessException);
    });

    it('should not throw when templateLineId is a valid string', () => {
      expect(() =>
        BudgetLineInvariants.validateTemplateLineIdExists(
          '123e4567-e89b-12d3-a456-426614174000',
        ),
      ).not.toThrow();
    });
  });

  describe('validateSpreadFromLineSource', () => {
    it('rejects a zero-amount line (clean 400, not a 500 from splitTotalPreserving)', () => {
      expect(() =>
        BudgetLineInvariants.validateSpreadFromLineSource(
          spreadSourceLine({ amount: 0 }),
        ),
      ).toThrow(BusinessException);
    });

    it('rejects a line already part of a spread group', () => {
      expect(() =>
        BudgetLineInvariants.validateSpreadFromLineSource(
          spreadSourceLine({ spreadGroupId: 'grp-1' }),
        ),
      ).toThrow(BusinessException);
    });

    it('accepts a positive one-off expense line', () => {
      expect(() =>
        BudgetLineInvariants.validateSpreadFromLineSource(spreadSourceLine()),
      ).not.toThrow();
    });
  });
});

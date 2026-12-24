import { describe, it, expect } from 'bun:test';
import { BudgetLineInvariants } from './budget-line.invariants';
import { BusinessException } from '@common/exceptions/business.exception';
import type { BudgetLineCreate, BudgetLineUpdate } from 'pulpe-shared';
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
  describe('validateCreate', () => {
    it('should throw when budgetId is missing', () => {
      const dto = {
        name: 'Test',
        amount: 100,
        kind: 'expense',
        recurrence: 'fixed',
      } as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should throw when amount is negative', () => {
      const dto = {
        budgetId: 'budget-1',
        name: 'Test',
        amount: -1,
        kind: 'expense',
        recurrence: 'fixed',
      } as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should accept amount of zero', () => {
      const dto = {
        budgetId: 'budget-1',
        name: 'Test',
        amount: 0,
        kind: 'expense',
        recurrence: 'fixed',
      } as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).not.toThrow();
    });

    it('should throw when amount is missing', () => {
      const dto = {
        budgetId: 'budget-1',
        name: 'Test',
        kind: 'expense',
        recurrence: 'fixed',
      } as unknown as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should throw when name is empty', () => {
      const dto = {
        budgetId: 'budget-1',
        name: '   ',
        amount: 100,
        kind: 'expense',
        recurrence: 'fixed',
      } as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should not throw for valid create data', () => {
      const dto = {
        budgetId: 'budget-1',
        name: 'Loyer',
        amount: 1200,
        kind: 'expense',
        recurrence: 'fixed',
      } as BudgetLineCreate;

      expect(() => BudgetLineInvariants.validateCreate(dto)).not.toThrow();
    });
  });

  // Le domaine rejoue les gardes du schéma parce que l'API reçoit aussi des
  // appels directs. Un retrait planifié est un revenu ponctuel encore à venir :
  // chaque état fermé ici est un état où le montant serait compté deux fois ou
  // n'aurait pas de sens comptable.
  describe('validateCreate — planned savings-goal withdrawal', () => {
    const plannedWithdrawal = (
      overrides: Partial<BudgetLineCreate> = {},
    ): BudgetLineCreate =>
      ({
        budgetId: 'budget-1',
        name: 'Retrait vacances',
        amount: 500,
        kind: 'income',
        recurrence: 'one_off',
        sourceSavingsGoalId: 'goal-1',
        ...overrides,
      }) as BudgetLineCreate;

    it('should accept an unchecked one-off income drawn from a goal', () => {
      expect(() =>
        BudgetLineInvariants.validateCreate(plannedWithdrawal()),
      ).not.toThrow();
    });

    it.each([
      ['an expense', { kind: 'expense' }],
      ['a saving', { kind: 'saving' }],
      ['a recurring line', { recurrence: 'fixed' }],
      ['an already-checked line', { checkedAt: '2026-08-01T00:00:00.000Z' }],
      ['a contribution to another goal', { savingsGoalId: 'goal-2' }],
    ])('should reject %s as a source line', (_label, overrides) => {
      expect(() =>
        BudgetLineInvariants.validateCreate(
          plannedWithdrawal(overrides as Partial<BudgetLineCreate>),
        ),
      ).toThrow(BusinessException);
    });

    it('should leave an ordinary line untouched by the source rules', () => {
      expect(() =>
        BudgetLineInvariants.validateCreate({
          budgetId: 'budget-1',
          name: 'Salaire',
          amount: 4000,
          kind: 'income',
          recurrence: 'fixed',
        } as BudgetLineCreate),
      ).not.toThrow();
    });
  });

  describe('validateUpdate', () => {
    it('should throw when amount is negative', () => {
      const dto = { amount: -10 } as BudgetLineUpdate;

      expect(() => BudgetLineInvariants.validateUpdate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should throw when name is empty string', () => {
      const dto = { name: '' } as BudgetLineUpdate;

      expect(() => BudgetLineInvariants.validateUpdate(dto)).toThrow(
        BusinessException,
      );
    });

    it('should not throw when amount is zero', () => {
      const dto = { amount: 0 } as BudgetLineUpdate;

      expect(() => BudgetLineInvariants.validateUpdate(dto)).not.toThrow();
    });

    it('should not throw for valid partial update', () => {
      const dto = { name: 'Nouveau nom', amount: 500 } as BudgetLineUpdate;

      expect(() => BudgetLineInvariants.validateUpdate(dto)).not.toThrow();
    });
  });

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

    it('should reject a merged planned withdrawal with a structural change', () => {
      expect(() =>
        BudgetLineInvariants.validateMergedUpdate(
          plannedWithdrawal({ recurrence: 'fixed' }),
        ),
      ).toThrow(BusinessException);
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

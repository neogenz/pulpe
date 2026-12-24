import { describe, it, expect, beforeEach } from 'bun:test';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import { BudgetMapper } from './budget.mapper';
import type { Budget, BudgetWithDetails } from '../../domain/budget.entity';

const baseLine: BudgetLine = {
  id: 'line-1',
  budgetId: 'budget-1',
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  spreadGroupId: null,
  savingsWithdrawalGroupId: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  name: 'Prime assurance',
  amount: 100,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'expense',
  recurrence: 'one_off',
  tagIds: [],
  isManuallyAdjusted: false,
  checkedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const baseTransaction: Transaction = {
  id: 'tx-1',
  budgetId: 'budget-1',
  budgetLineId: null,
  accountId: null,
  assetId: null,
  name: 'Salaire',
  amount: 3000,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'income',
  transactionDate: '2026-01-05',
  tagIds: [],
  checkedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
};

const baseBudget: Budget = {
  id: 'budget-1',
  userId: 'user-1',
  templateId: 'template-1',
  month: 1,
  year: 2026,
  description: 'Janvier',
  endingBalance: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('BudgetMapper spreadGroupId', () => {
  let mapper: BudgetMapper;

  beforeEach(() => {
    mapper = new BudgetMapper();
  });

  describe('toBudgetLineApi', () => {
    it('carries a non-null spreadGroupId through to the API DTO', () => {
      const entity: BudgetLine = {
        ...baseLine,
        spreadGroupId: 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
        savingsWithdrawalGroupId: null,
      };

      const dto = mapper.toBudgetLineApi(entity);

      expect(dto.spreadGroupId).toBe('a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d');
    });

    it('keeps spreadGroupId null for a non-spread line', () => {
      const dto = mapper.toBudgetLineApi({ ...baseLine, spreadGroupId: null });

      expect(dto.spreadGroupId).toBeNull();
    });
  });

  describe('toBudgetDetailsResponse', () => {
    it('serves a separated account in its own section with its name', () => {
      const response = mapper.toBudgetDetailsResponse({
        budget: baseBudget,
        budgetLines: [],
        transactions: [],
        separatedAccounts: [
          {
            accountId: 'chantier',
            accountName: 'Chantier Dupont',
            budgetLines: [
              { ...baseLine, id: 'carreleur', accountId: 'chantier' },
            ],
            transactions: [],
          },
        ],
        rollover: 0,
        previousBudgetId: null,
      });

      expect(response.data.budgetLines).toEqual([]);
      expect(response.data.separatedAccounts).toHaveLength(1);
      expect(response.data.separatedAccounts[0]).toMatchObject({
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
      });
      expect(response.data.separatedAccounts[0].budgetLines[0].id).toBe(
        'carreleur',
      );
    });

    it('carries spreadGroupId through the details-response budget lines', () => {
      const composite: BudgetWithDetails = {
        budget: baseBudget,
        budgetLines: [
          {
            ...baseLine,
            id: 'spread-line',
            spreadGroupId: 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
            savingsWithdrawalGroupId: null,
          },
          { ...baseLine, id: 'plain-line', spreadGroupId: null },
        ],
        transactions: [],
        separatedAccounts: [],
        rollover: 0,
        previousBudgetId: null,
      };

      const response = mapper.toBudgetDetailsResponse(composite);

      const spreadLine = response.data.budgetLines.find(
        (line) => line.id === 'spread-line',
      );
      const plainLine = response.data.budgetLines.find(
        (line) => line.id === 'plain-line',
      );
      expect(spreadLine?.spreadGroupId).toBe(
        'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      );
      expect(plainLine?.spreadGroupId).toBeNull();
    });
  });
});

describe('BudgetMapper sourceSavingsGoal (PUL-329)', () => {
  let mapper: BudgetMapper;

  beforeEach(() => {
    mapper = new BudgetMapper();
  });

  describe('toTransactionApi', () => {
    it('carries sourceSavingsGoalId and sourceSavingsGoalName through to the API DTO', () => {
      const entity: Transaction = {
        ...baseTransaction,
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Vacances',
      };

      const dto = mapper.toTransactionApi(entity);

      expect(dto.sourceSavingsGoalId).toBe('goal-1');
      expect(dto.sourceSavingsGoalName).toBe('Vacances');
    });

    it('keeps the origin null for a transaction with no savings-goal source', () => {
      const dto = mapper.toTransactionApi(baseTransaction);

      expect(dto.sourceSavingsGoalId).toBeNull();
      expect(dto.sourceSavingsGoalName).toBeNull();
    });
  });

  describe('toBudgetDetailsResponse', () => {
    it('carries the savings-goal origin through the details-response transactions', () => {
      const composite: BudgetWithDetails = {
        budget: baseBudget,
        budgetLines: [],
        transactions: [
          {
            ...baseTransaction,
            id: 'origin-tx',
            sourceSavingsGoalId: 'goal-1',
            sourceSavingsGoalName: 'Vacances',
          },
          { ...baseTransaction, id: 'plain-tx' },
        ],
        separatedAccounts: [],
        rollover: 0,
        previousBudgetId: null,
      };

      const response = mapper.toBudgetDetailsResponse(composite);

      const originTx = response.data.transactions.find(
        (tx) => tx.id === 'origin-tx',
      );
      const plainTx = response.data.transactions.find(
        (tx) => tx.id === 'plain-tx',
      );
      expect(originTx?.sourceSavingsGoalId).toBe('goal-1');
      expect(originTx?.sourceSavingsGoalName).toBe('Vacances');
      expect(plainTx?.sourceSavingsGoalId).toBeNull();
      expect(plainTx?.sourceSavingsGoalName).toBeNull();
    });
  });

  // Le retrait ANNONCÉ vit sur la prévision (PUL-329 v2), pas seulement sur le
  // réel : sans ces deux champs dans la réponse, la ligne revient anonyme et
  // l'écran ne peut ni afficher « Pris sur · … » ni proposer de la réaliser.
  describe('toBudgetLineApi', () => {
    it('carries sourceSavingsGoalId and sourceSavingsGoalName through to the API DTO', () => {
      const dto = mapper.toBudgetLineApi({
        ...baseLine,
        kind: 'income',
        sourceSavingsGoalId: 'goal-1',
        sourceSavingsGoalName: 'Vacances',
      });

      expect(dto.sourceSavingsGoalId).toBe('goal-1');
      expect(dto.sourceSavingsGoalName).toBe('Vacances');
    });

    it('keeps a readable name when the goal behind it was deleted', () => {
      const dto = mapper.toBudgetLineApi({
        ...baseLine,
        kind: 'income',
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: 'Vacances',
      });

      expect(dto.sourceSavingsGoalId).toBeNull();
      expect(dto.sourceSavingsGoalName).toBe('Vacances');
    });

    it('keeps the origin null for an ordinary forecast', () => {
      const dto = mapper.toBudgetLineApi(baseLine);

      expect(dto.sourceSavingsGoalId).toBeNull();
      expect(dto.sourceSavingsGoalName).toBeNull();
    });
  });

  describe('toBudgetDetailsResponse budget lines', () => {
    it('carries the savings-goal origin through the details-response budget lines', () => {
      const composite: BudgetWithDetails = {
        budget: baseBudget,
        budgetLines: [
          {
            ...baseLine,
            id: 'withdrawal-line',
            kind: 'income',
            sourceSavingsGoalId: 'goal-1',
            sourceSavingsGoalName: 'Vacances',
          },
          { ...baseLine, id: 'plain-line' },
        ],
        transactions: [],
        separatedAccounts: [],
        rollover: 0,
        previousBudgetId: null,
      };

      const response = mapper.toBudgetDetailsResponse(composite);

      const withdrawalLine = response.data.budgetLines.find(
        (line) => line.id === 'withdrawal-line',
      );
      const plainLine = response.data.budgetLines.find(
        (line) => line.id === 'plain-line',
      );
      expect(withdrawalLine?.sourceSavingsGoalId).toBe('goal-1');
      expect(withdrawalLine?.sourceSavingsGoalName).toBe('Vacances');
      expect(plainLine?.sourceSavingsGoalId).toBeNull();
      expect(plainLine?.sourceSavingsGoalName).toBeNull();
    });
  });
});

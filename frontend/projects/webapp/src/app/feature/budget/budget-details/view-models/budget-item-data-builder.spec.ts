import { describe, it, expect } from 'vitest';
import { buildViewData } from './budget-item-data-builder';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '../../../../testing/mock-factories';
import type {
  BudgetLineTableItem,
  TableRowItem,
  TransactionTableItem,
} from './table-items.view-model';

/**
 * Helper to filter out group headers and get only data items
 */
const filterDataItems = (
  items: TableRowItem[],
): (BudgetLineTableItem | TransactionTableItem)[] =>
  items.filter(
    (item): item is BudgetLineTableItem | TransactionTableItem =>
      item.metadata.itemType !== 'group_header',
  );

describe('buildViewData', () => {
  it('should give a movement its own row only outside any forecast', () => {
    const rows = filterDataItems(
      buildViewData({
        budgetLines: [createMockBudgetLine({ id: 'line-1' })],
        transactions: [
          createMockTransaction({ id: 'free', budgetLineId: null }),
          createMockTransaction({ id: 'allocated', budgetLineId: 'line-1' }),
        ],
      }),
    );

    expect(rows.map((row) => row.data.id)).toEqual(['line-1', 'free']);
  });

  describe('goal withdrawal realization', () => {
    const sourceLine = createMockBudgetLine({
      id: 'withdrawal-line',
      amount: 500,
      kind: 'income',
      sourceSavingsGoalId: 'goal-1',
      sourceSavingsGoalName: 'Voyage',
    });

    const pointedState = (amounts: number[], line = sourceLine) =>
      (
        filterDataItems(
          buildViewData({
            budgetLines: [line],
            transactions: amounts.map((amount) =>
              createMockTransaction({
                budgetLineId: line.id,
                amount,
                kind: 'income',
              }),
            ),
          }),
        )[0] as BudgetLineTableItem
      ).metadata.isPointed;

    it('should read pointed only once allocated Reals cover the forecast', () => {
      expect(pointedState([])).toBe(false);
      expect(pointedState([200])).toBe(false);
      expect(pointedState([500])).toBe(true);
    });

    it('should ignore checkedAt on a live source line', () => {
      expect(
        pointedState([], { ...sourceLine, checkedAt: '2026-01-01T00:00:00Z' }),
      ).toBe(false);
    });

    it('should fall back to checkedAt once the goal is gone', () => {
      const orphan = {
        ...sourceLine,
        sourceSavingsGoalId: null,
        checkedAt: '2026-01-01T00:00:00Z',
      };
      expect(pointedState([], orphan)).toBe(true);
    });
  });

  describe('Display Order Business Rules', () => {
    it('should display budget lines before transactions', () => {
      // Arrange
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'budget-1',
          name: 'Salary',
          amount: 5000,
          kind: 'income',
          recurrence: 'fixed',
        }),
      ];
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'transaction-1',
          name: 'Coffee',
          amount: 5,
          kind: 'expense',
        }),
      ];

      // Act
      const result = buildViewData({
        budgetLines,
        transactions,
      });

      // Assert
      const dataItems = filterDataItems(result);
      expect(dataItems).toHaveLength(2);
      expect(dataItems[0].metadata.itemType).toBe('budget_line');
      expect(dataItems[0].data.name).toBe('Salary');
      expect(dataItems[1].metadata.itemType).toBe('transaction');
      expect(dataItems[1].data.name).toBe('Coffee');
    });

    it('should order budget lines by recurrence then createdAt', () => {
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'fixed-new',
          name: 'Fixed New',
          recurrence: 'fixed',
          createdAt: '2024-02-01T00:00:00Z',
        }),
        createMockBudgetLine({
          id: 'oneoff',
          name: 'One Off',
          recurrence: 'one_off',
          createdAt: '2024-01-01T00:00:00Z',
        }),
        createMockBudgetLine({
          id: 'fixed-old',
          name: 'Fixed Old',
          recurrence: 'fixed',
          createdAt: '2024-01-01T00:00:00Z',
        }),
      ];

      const result = buildViewData({
        budgetLines,
        transactions: [],
      });

      const dataItems = filterDataItems(result);
      expect(dataItems.map((item) => item.data.id)).toEqual([
        'fixed-old',
        'fixed-new',
        'oneoff',
      ]);
    });

    it('should maintain ordering across mixed data types with date priority, grouped by kind', () => {
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'fixed-early',
          name: 'Fixed Early',
          recurrence: 'fixed',
          createdAt: '2024-01-01T00:00:00Z',
          kind: 'income',
        }),
        createMockBudgetLine({
          id: 'fixed-late',
          name: 'Fixed Late',
          recurrence: 'fixed',
          createdAt: '2024-02-01T00:00:00Z',
          kind: 'expense',
        }),
      ];
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'transaction-late',
          name: 'Transaction Late',
          amount: 200,
          kind: 'expense',
          transactionDate: '2024-04-02',
        }),
        createMockTransaction({
          id: 'transaction-early',
          name: 'Transaction Early',
          amount: 80,
          kind: 'income',
          transactionDate: '2024-04-01',
        }),
      ];

      const result = buildViewData({
        budgetLines,
        transactions,
      });

      // Items are grouped by kind (income, saving, expense), then sorted within each group
      const dataItems = filterDataItems(result);
      expect(dataItems.map((item) => item.data.id)).toEqual([
        'fixed-early', // income group: budget line first
        'transaction-early', // income group: transaction
        'fixed-late', // expense group: budget line first
        'transaction-late', // expense group: transaction
      ]);
    });
  });

  describe('Cumulative Balance Calculation', () => {
    it('should calculate cumulative balance for all items', () => {
      // Arrange
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'salary',
          name: 'Salary',
          amount: 5000,
          kind: 'income',
          recurrence: 'fixed',
        }),
        createMockBudgetLine({
          id: 'rent',
          name: 'Rent',
          amount: 1500,
          kind: 'expense',
          recurrence: 'fixed',
        }),
      ];
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'grocery',
          name: 'Grocery',
          amount: 200,
          kind: 'expense',
        }),
      ];

      // Act
      const result = buildViewData({
        budgetLines,
        transactions,
      });

      // Assert
      const dataItems = filterDataItems(result);
      expect(dataItems).toHaveLength(3);

      // All items should have cumulative balance calculated
      dataItems.forEach((item) => {
        expect(typeof item.metadata.cumulativeBalance).toBe('number');
      });

      // Expected cumulative calculation based on sorted order
      expect(dataItems[0].metadata.cumulativeBalance).toBe(5000); // Salary: +5000
      expect(dataItems[1].metadata.cumulativeBalance).toBe(3500); // Rent: 5000 - 1500 = 3500
      expect(dataItems[2].metadata.cumulativeBalance).toBe(3300); // Grocery: 3500 - 200 = 3300
    });

    it('should handle negative balances correctly', () => {
      // Arrange
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'salary',
          name: 'Salary',
          amount: 2000,
          kind: 'income',
          recurrence: 'fixed',
        }),
        createMockBudgetLine({
          id: 'expensive-rent',
          name: 'Expensive Rent',
          amount: 2500,
          kind: 'expense',
          recurrence: 'fixed',
        }),
      ];

      // Act
      const result = buildViewData({
        budgetLines,
        transactions: [],
      });

      // Assert
      const dataItems = filterDataItems(result);
      expect(dataItems).toHaveLength(2);
      expect(dataItems[0].metadata.cumulativeBalance).toBe(2000); // Income
      expect(dataItems[1].metadata.cumulativeBalance).toBe(-500); // Negative balance
    });

    it('should calculate cumulative balance in display order (after grouping by kind)', () => {
      // Arrange - items with different kinds that will be reordered by grouping
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'expense-first',
          name: 'Rent',
          amount: 1000,
          kind: 'expense',
          recurrence: 'fixed',
          createdAt: '2024-01-01T00:00:00Z',
        }),
        createMockBudgetLine({
          id: 'income-second',
          name: 'Salary',
          amount: 3000,
          kind: 'income',
          recurrence: 'fixed',
          createdAt: '2024-01-02T00:00:00Z',
        }),
        createMockBudgetLine({
          id: 'saving-third',
          name: 'Emergency Fund',
          amount: 500,
          kind: 'saving',
          recurrence: 'fixed',
          createdAt: '2024-01-03T00:00:00Z',
        }),
      ];

      // Act
      const result = buildViewData({
        budgetLines,
        transactions: [],
      });

      // Assert - display order is grouped by kind: income → saving → expense
      const dataItems = filterDataItems(result);
      expect(dataItems).toHaveLength(3);

      // Income first
      expect(dataItems[0].data.name).toBe('Salary');
      expect(dataItems[0].metadata.cumulativeBalance).toBe(3000); // +3000

      // Saving second
      expect(dataItems[1].data.name).toBe('Emergency Fund');
      expect(dataItems[1].metadata.cumulativeBalance).toBe(2500); // 3000 - 500

      // Expense last
      expect(dataItems[2].data.name).toBe('Rent');
      expect(dataItems[2].metadata.cumulativeBalance).toBe(1500); // 2500 - 1000
    });

    it('should accumulate balance from openingBalance when provided', () => {
      // Arrange
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'salary',
          name: 'Salary',
          amount: 5000,
          kind: 'income',
          recurrence: 'fixed',
        }),
        createMockBudgetLine({
          id: 'rent',
          name: 'Rent',
          amount: 1500,
          kind: 'expense',
          recurrence: 'fixed',
        }),
      ];

      // Act — pass openingBalance simulating a rollover from previous month
      const result = buildViewData({
        budgetLines,
        transactions: [],
        openingBalance: 200,
      });

      // Assert — display order: Salary (income) → Rent (expense), seeded from openingBalance
      const dataItems = filterDataItems(result);
      expect(dataItems).toHaveLength(2);

      expect(dataItems[0].data.name).toBe('Salary');
      expect(dataItems[0].metadata.cumulativeBalance).toBe(5200); // 200 + 5000
      expect(dataItems[1].data.name).toBe('Rent');
      expect(dataItems[1].metadata.cumulativeBalance).toBe(3700); // 5200 - 1500
    });
  });

  describe('Edge Cases and Boundary Conditions', () => {
    it('should handle empty budgetLines and transactions', () => {
      // Arrange & Act
      const result = buildViewData({
        budgetLines: [],
        transactions: [],
      });

      // Assert
      expect(result).toHaveLength(0);
      expect(Array.isArray(result)).toBe(true);
    });

    it('should expose template linkage and propagation lock flags for budget lines', () => {
      const budgetLines: BudgetLine[] = [
        createMockBudgetLine({
          id: 'linked-line',
          templateLineId: 'tpl-1',
          isManuallyAdjusted: false,
        }),
        createMockBudgetLine({
          id: 'locked-line',
          templateLineId: 'tpl-2',
          isManuallyAdjusted: true,
        }),
        createMockBudgetLine({
          id: 'manual-line',
          templateLineId: null,
          isManuallyAdjusted: true,
        }),
      ];

      const result = buildViewData({
        budgetLines,
        transactions: [],
      });

      const dataItems = filterDataItems(result);
      const linked = dataItems.find((item) => item.data.id === 'linked-line');
      const locked = dataItems.find((item) => item.data.id === 'locked-line');
      const manual = dataItems.find((item) => item.data.id === 'manual-line');

      expect(linked?.metadata.isTemplateLinked).toBe(true);
      expect(linked?.metadata.isPropagationLocked).toBe(false);

      expect(locked?.metadata.isTemplateLinked).toBe(true);
      expect(locked?.metadata.isPropagationLocked).toBe(true);

      expect(manual?.metadata.isTemplateLinked).toBe(false);
      expect(manual?.metadata.isPropagationLocked).toBe(false);
    });
  });
});

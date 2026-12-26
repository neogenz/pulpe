import { describe, expect, it } from 'vitest';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { buildViewData } from './budget-item-data-builder';

const SPREAD_GROUP_ID = '11111111-1111-1111-1111-111111111111';

/**
 * PUL-17: the flags behind the "Lissé" pill and the "Lisser" action, asserted
 * against the real builder so that they stay the rule the templates read.
 */
describe('budget-item-data-builder — spreading (PUL-17)', () => {
  const metadataOf = (
    rows: { budgetLines?: BudgetLine[]; transactions?: Transaction[] },
    id: string,
  ) =>
    buildViewData({ budgetLines: [], transactions: [], ...rows }).find(
      (item) => 'data' in item && item.data.id === id,
    )?.metadata;

  it.each([
    ['set', { spreadGroupId: SPREAD_GROUP_ID }, true, SPREAD_GROUP_ID],
    ['null', { spreadGroupId: null }, false, null],
    ['absent', {}, false, null],
  ])(
    'should mark a line as spread from its spreadGroupId: %s',
    (_, overrides, isSpread, spreadGroupId) => {
      const line = createMockBudgetLine({ id: 'line', ...overrides });

      expect(metadataOf({ budgetLines: [line] }, 'line')).toMatchObject({
        isSpread,
        spreadGroupId,
      });
    },
  );

  it.each([
    ['a one-off positive expense not spread yet', {}, true],
    ['an income', { kind: 'income' as const }, false],
    ['a recurrent line', { recurrence: 'fixed' as const }, false],
    ['a line already spread', { spreadGroupId: SPREAD_GROUP_ID }, false],
    ['a line without a positive amount', { amount: 0 }, false],
  ])('should offer to spread a line: %s', (_, overrides, canSpread) => {
    const line = createMockBudgetLine({
      id: 'line',
      recurrence: 'one_off',
      kind: 'expense',
      amount: 1200,
      ...overrides,
    });

    expect(metadataOf({ budgetLines: [line] }, 'line')).toMatchObject({
      canSpread,
    });
  });

  it.each([
    ['a positive expense', {}, true],
    ['an income', { kind: 'income' as const }, false],
    ['a movement without a positive amount', { amount: 0 }, false],
  ])(
    'should offer to spread a free movement: %s',
    (_, overrides, canSpread) => {
      const transaction = createMockTransaction({
        id: 'free',
        budgetLineId: null,
        kind: 'expense',
        amount: 800,
        ...overrides,
      });

      expect(metadataOf({ transactions: [transaction] }, 'free')).toMatchObject(
        { canSpread },
      );
    },
  );

  // Its spread comes from the envelope it belongs to: the builder leaves it out
  // of the top-level list, so no "Lisser" is ever offered on it.
  it('should not surface an allocated movement as a row of its own', () => {
    const line = createMockBudgetLine({ id: 'parent' });
    const allocated = createMockTransaction({
      id: 'allocated',
      budgetLineId: 'parent',
    });

    const rows = { budgetLines: [line], transactions: [allocated] };
    expect(metadataOf(rows, 'parent')).toBeDefined();
    expect(metadataOf(rows, 'allocated')).toBeUndefined();
  });
});

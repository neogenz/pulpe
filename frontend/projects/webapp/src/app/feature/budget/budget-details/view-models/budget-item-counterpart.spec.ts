import { describe, expect, it } from 'vitest';
import { createMockBudgetLine } from '@app/testing/mock-factories';
import { buildViewData, type LinkedAssets } from './budget-item-data-builder';
import { isDataRow, type BudgetLineTableItem } from './table-items.view-model';

const PILIER_ID = '11111111-1111-4111-8111-111111111111';
const CREDIT_ID = '22222222-2222-4222-8222-222222222222';
const ASSETS: LinkedAssets = new Map([
  [PILIER_ID, { name: 'Pilier 3a', direction: 'own' }],
  [CREDIT_ID, { name: 'Crédit auto', direction: 'owe' }],
]);

function counterpartOf(
  overrides: Parameters<typeof createMockBudgetLine>[0],
  linkedAssets: LinkedAssets = ASSETS,
) {
  const [line] = buildViewData({
    budgetLines: [createMockBudgetLine({ id: 'line-1', ...overrides })],
    transactions: [],
    linkedAssets,
  }).filter(isDataRow) as BudgetLineTableItem[];
  return line.metadata.counterpart;
}

describe('budget-item-data-builder — linked account', () => {
  it('should name the account an expense is paid into', () => {
    expect(counterpartOf({ kind: 'expense', assetId: PILIER_ID })).toEqual({
      labelKey: 'netWorth.link.ownLabel',
      name: 'Pilier 3a',
    });
  });

  it('should name the debt an expense repays', () => {
    expect(counterpartOf({ kind: 'expense', assetId: CREDIT_ID })).toEqual({
      labelKey: 'netWorth.link.oweLabel',
      name: 'Crédit auto',
    });
  });

  it('should name the account an income is drawn from', () => {
    expect(counterpartOf({ kind: 'income', assetId: PILIER_ID })).toEqual({
      labelKey: 'netWorth.link.drawnFrom',
      name: 'Pilier 3a',
    });
  });

  it('should show nothing without a link, or while the accounts are unknown', () => {
    expect(counterpartOf({ kind: 'expense', assetId: null })).toBeNull();
    expect(
      counterpartOf({ kind: 'expense', assetId: PILIER_ID }, new Map()),
    ).toBeNull();
  });
});

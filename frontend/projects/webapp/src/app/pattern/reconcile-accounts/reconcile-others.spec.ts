import { describe, expect, it } from 'vitest';

import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { shownToPoint } from './reconcile-others';

const CHECKED_AT = '2026-11-03T10:00:00Z';
const ACCOUNT = 'chantier';

// The link opens the budget on « À pointer », which hides a checked prévision
// with its movements, and a goal withdrawal once realized: it counts only what shows there.
describe('shownToPoint', () => {
  const withdrawal = createMockBudgetLine({
    id: 'line-withdrawal',
    amount: 500,
    kind: 'income',
    sourceSavingsGoalId: 'goal-1',
  });
  const withdrawalIncome = createMockTransaction({
    id: 'tx-withdrawal',
    budgetLineId: withdrawal.id,
    amount: 500,
    kind: 'income',
    checkedAt: CHECKED_AT,
  });

  it('should hide the movements of a checked prévision and a realized withdrawal', () => {
    const assurance = createMockBudgetLine({ id: 'line-assurance' });
    const loyer = createMockBudgetLine({
      id: 'line-loyer',
      checkedAt: CHECKED_AT,
    });
    const essence = createMockTransaction({ id: 'tx-essence' });
    const onAssurance = createMockTransaction({
      id: 'tx-assurance',
      budgetLineId: assurance.id,
    });
    const transactions = [
      essence,
      onAssurance,
      createMockTransaction({ id: 'tx-loyer', budgetLineId: loyer.id }),
      withdrawalIncome,
    ];
    const toPoint = shownToPoint({ transactions, separatedAccounts: [] });

    expect(
      toPoint({ budgetLines: [assurance, loyer, withdrawal], transactions }),
    ).toEqual({
      budgetLines: [assurance],
      transactions: [essence, onAssurance],
    });
  });

  it('should count the checked income of a separated account, absent from what is left to point', () => {
    const toPoint = shownToPoint({
      transactions: [],
      separatedAccounts: [
        {
          accountId: ACCOUNT,
          accountName: 'Chantier Dupont',
          budgetLines: [withdrawal],
          transactions: [withdrawalIncome],
        },
      ],
    });

    expect(toPoint({ budgetLines: [withdrawal], transactions: [] })).toEqual({
      budgetLines: [],
      transactions: [],
    });
  });
});

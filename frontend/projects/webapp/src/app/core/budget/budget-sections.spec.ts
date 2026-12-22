import { describe, expect, it } from 'vitest';
import {
  createMockBudget,
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import type { BudgetDetailsViewModel } from '@features/budget/budget-details/view-models/budget-details.view-model';
import { flattenSections, placeBySide } from './budget-sections';

const DUPONT = 'dupont';
const COMPTE = 'compte-courant';
const names = new Map([[DUPONT, 'Chantier Dupont']]);

const menuisier = createMockTransaction({
  id: 'menuisier',
  budgetLineId: null,
  amount: 5000,
  accountId: DUPONT,
});
const courses = createMockTransaction({
  id: 'courses',
  budgetLineId: null,
  amount: 80,
  accountId: null,
});
const details: BudgetDetailsViewModel = {
  ...createMockBudget(),
  budgetLines: [createMockBudgetLine({ id: 'salaire', accountId: COMPTE })],
  transactions: [courses],
  separatedAccounts: [
    {
      accountId: DUPONT,
      accountName: 'Chantier Dupont',
      budgetLines: [],
      transactions: [menuisier],
    },
  ],
};

describe('separated sections', () => {
  it('flattens both sides into one ledger', () => {
    const flat = flattenSections(details);
    expect(flat.transactions.map((tx) => tx.id)).toEqual([
      'courses',
      'menuisier',
    ]);
    expect(flat.separatedAccounts).toEqual([]);
  });

  it('CA14: puts a movement without an account back on the budget side', () => {
    const placed = placeBySide(flattenSections(details), names);
    expect(placed.transactions.map((tx) => tx.id)).toEqual(['courses']);
    expect(placed.separatedAccounts[0].transactions).toEqual([menuisier]);
  });

  it('CA13: a movement moved to a budget account leaves its section, and comes back', () => {
    const moved = flattenSections(details);
    moved.transactions = moved.transactions.map((tx) =>
      tx.id === 'menuisier' ? { ...tx, accountId: COMPTE } : tx,
    );
    const out = placeBySide(moved, names);
    expect(out.transactions.map((tx) => tx.id)).toEqual([
      'courses',
      'menuisier',
    ]);
    expect(out.separatedAccounts).toEqual([]);

    const back = flattenSections(out);
    back.transactions = back.transactions.map((tx) =>
      tx.id === 'menuisier' ? { ...tx, accountId: DUPONT } : tx,
    );
    expect(placeBySide(back, names).separatedAccounts[0].transactions).toEqual([
      { ...menuisier },
    ]);
  });

  it('lists the sections by account name', () => {
    const lyon = createMockTransaction({ id: 'lyon', accountId: 'lyon' });
    const flat = flattenSections(details);
    flat.transactions.push(lyon);
    const placed = placeBySide(
      flat,
      new Map([
        [DUPONT, 'Chantier Dupont'],
        ['lyon', 'Chantier Lyon'],
      ]),
    );
    expect(placed.separatedAccounts.map((s) => s.accountName)).toEqual([
      'Chantier Dupont',
      'Chantier Lyon',
    ]);
  });
});

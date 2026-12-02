import { describe, expect, it } from 'bun:test';
import type {
  BudgetLineDecrypted,
  TransactionDecrypted,
} from './budget.entity';
import { separatedSections } from './separated-sections';

const line = (id: string, accountId: string | null) =>
  ({ id, accountId }) as BudgetLineDecrypted;
const tx = (id: string, accountId: string | null, budgetLineId?: string) =>
  ({
    id,
    accountId,
    budgetLineId: budgetLineId ?? null,
  }) as TransactionDecrypted;
const account = (id: string, name: string, separatedFromBudget: boolean) => ({
  id,
  name,
  direction: 'own' as const,
  archivedAt: null,
  separatedFromBudget,
  currency: 'CHF' as const,
});

const accounts = [
  account('courant', 'Compte courant', false),
  account('chantier', 'Chantier Dupont', true),
  account('abri', 'Abri de jardin', true),
  account('vide', 'Sans mouvement', true),
];

describe('separatedSections', () => {
  it('moves the separated movements out of the budget lists, sorted by name', () => {
    const result = separatedSections(
      [
        line('salaire', 'courant'),
        line('carreleur', 'chantier'),
        line('sans', null),
      ],
      [
        tx('menuisier', 'chantier'),
        tx('reel', null, 'carreleur'),
        tx('bois', 'abri'),
        tx('courses', 'courant'),
      ],
      accounts,
    );

    expect(result.budgetLines.map((l) => l.id)).toEqual(['salaire', 'sans']);
    expect(result.transactions.map((t) => t.id)).toEqual(['courses']);
    expect(result.separatedAccounts.map((s) => s.accountName)).toEqual([
      'Abri de jardin',
      'Chantier Dupont',
    ]);
    expect(result.separatedAccounts[1].transactions.map((t) => t.id)).toEqual([
      'menuisier',
      'reel',
    ]);
  });

  it('returns the input untouched without a separated account', () => {
    const lines = [line('a', 'courant'), line('b', null)];
    const result = separatedSections(lines, [], [accounts[0]]);

    expect(result.budgetLines).toEqual(lines);
    expect(result.separatedAccounts).toEqual([]);
  });
});

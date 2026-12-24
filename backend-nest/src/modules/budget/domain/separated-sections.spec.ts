import { describe, expect, it } from 'bun:test';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import {
  earlierSeparatedMonths,
  separatedSections,
} from './separated-sections';

const line = (id: string, accountId: string | null) =>
  ({ id, accountId }) as BudgetLine;
const tx = (id: string, accountId: string | null, budgetLineId?: string) =>
  ({
    id,
    accountId,
    budgetLineId: budgetLineId ?? null,
  }) as Transaction;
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

describe('earlierSeparatedMonths (PUL-391 decision D)', () => {
  const budgets = [
    { id: 'sep', month: 9, year: 2026 },
    { id: 'dec', month: 12, year: 2026 },
    { id: 'oct', month: 10, year: 2026 },
    { id: 'nov', month: 11, year: 2026 },
    { id: 'dec25', month: 12, year: 2025 },
  ];
  const NOVEMBER = { month: 11, year: 2026 };
  const prevision = (
    id: string,
    budgetId: string,
    accountId: string,
    checkedAt: string | null = null,
  ) => ({ id, budgetId, accountId, checkedAt }) as BudgetLine;
  const movement = (
    id: string,
    budgetId: string,
    accountId: string | null,
    checkedAt: string | null = null,
    budgetLineId: string | null = null,
  ) =>
    ({
      id,
      budgetId,
      accountId,
      checkedAt,
      budgetLineId,
    }) as Transaction;
  const archived = {
    ...account('ancien', 'Ancien chantier', true),
    archivedAt: '2026-10-20T00:00:00Z',
  };
  const sections = (months: ReturnType<typeof earlierSeparatedMonths>) =>
    months.map((m) => [
      `${m.month}/${m.year}`,
      m.separatedAccounts.map((s) => [
        s.accountName,
        s.budgetLines.map((l) => l.id),
        s.transactions.map((t) => t.id),
      ]),
    ]);

  it('lists the unchecked movements of separated accounts strictly before the month, newest first', () => {
    const months = earlierSeparatedMonths(
      budgets,
      [],
      [
        movement('carreleur', 'oct', 'chantier'),
        movement('acompte', 'sep', 'chantier'),
        movement('ancien-solde', 'dec25', 'chantier'),
        movement('ce-mois', 'nov', 'chantier'),
        movement('a-venir', 'dec', 'chantier'),
      ],
      accounts,
      NOVEMBER,
    );

    expect(sections(months)).toEqual([
      ['10/2026', [['Chantier Dupont', [], ['carreleur']]]],
      ['9/2026', [['Chantier Dupont', [], ['acompte']]]],
      ['12/2025', [['Chantier Dupont', [], ['ancien-solde']]]],
    ]);
    expect(months[0].budgetId).toBe('oct');
  });

  it('leaves out what is checked and what is on the budget side, and drops empty months', () => {
    const months = earlierSeparatedMonths(
      budgets,
      [
        prevision('loyer', 'oct', 'courant'),
        prevision('bois', 'sep', 'chantier', '2026-09-10T10:00:00Z'),
      ],
      [
        movement('pointe', 'oct', 'chantier', '2026-10-12T10:00:00Z'),
        movement('courses', 'oct', 'courant'),
        movement('carreleur', 'oct', 'chantier'),
        movement('sans-compte', 'oct', null),
      ],
      accounts,
      NOVEMBER,
    );

    expect(sections(months)).toEqual([
      ['10/2026', [['Chantier Dupont', [], ['carreleur']]]],
    ]);
  });

  it('keeps a prévision unchecked or holding an unchecked real, with all its reals', () => {
    const months = earlierSeparatedMonths(
      budgets,
      [
        prevision('peintre', 'oct', 'chantier'),
        prevision('bois', 'oct', 'abri', '2026-10-03T10:00:00Z'),
        prevision('fini', 'oct', 'abri', '2026-10-03T10:00:00Z'),
      ],
      [
        movement('vis', 'oct', null, '2026-10-02T10:00:00Z', 'bois'),
        movement('planches', 'oct', null, null, 'bois'),
        movement('clous', 'oct', null, '2026-10-02T10:00:00Z', 'fini'),
      ],
      accounts,
      NOVEMBER,
    );

    expect(sections(months)).toEqual([
      [
        '10/2026',
        [
          ['Abri de jardin', ['bois'], ['vis', 'planches']],
          ['Chantier Dupont', ['peintre'], []],
        ],
      ],
    ]);
  });

  it('keeps an archived separated account', () => {
    const months = earlierSeparatedMonths(
      budgets,
      [],
      [movement('solde', 'oct', 'ancien')],
      [...accounts, archived],
      NOVEMBER,
    );

    expect(sections(months)).toEqual([
      ['10/2026', [['Ancien chantier', [], ['solde']]]],
    ]);
  });
});

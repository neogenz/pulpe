import { describe, expect, it } from 'vitest';

import type { Asset } from '../../schemas.js';
import {
  accountChoices,
  isAccountOffered,
  movementSide,
  separatedAccountIds,
  splitBySide,
  type SideAccount,
} from './account-sides.js';

// The ticket's data set (PUL-389), the same in AccountSidesTests.swift, plus a
// debt of the budget so the « owe » group is not empty.
type Account = SideAccount & { name: string };

function account(
  id: string,
  direction: Account['direction'],
  separatedFromBudget: boolean,
  archivedAt: string | null = null,
): Account {
  return { id, name: id, direction, separatedFromBudget, archivedAt };
}

const COMPTE_COURANT = account('compte-courant', 'own', false);
const LEASING = account('leasing', 'owe', false);
const CHANTIER_DUPONT = account('chantier-dupont', 'own', true);
const CARTE_PRO = account('carte-pro', 'owe', true);
const CHANTIER_LYON = account('chantier-lyon', 'own', true);
const ACCOUNTS = [
  COMPTE_COURANT,
  CHANTIER_DUPONT,
  LEASING,
  CARTE_PRO,
  CHANTIER_LYON,
];
const ARCHIVED_AT = '2026-11-30T08:00:00.000Z';

const ids = (accounts: readonly Account[]) => accounts.map(({ id }) => id);

describe('separatedAccountIds', () => {
  it('keeps an archived separated account apart', () => {
    const archived = { ...CHANTIER_DUPONT, archivedAt: ARCHIVED_AT };

    expect([
      ...separatedAccountIds([COMPTE_COURANT, archived, CARTE_PRO]),
    ]).toEqual(['chantier-dupont', 'carte-pro']);
  });
});

describe('accountChoices', () => {
  it('CA7: « Compte » lists the budget accounts, then the separated ones', () => {
    const choices = accountChoices(ACCOUNTS, { list: 'account' });

    expect(ids(choices.own)).toEqual(['compte-courant']);
    expect(ids(choices.owe)).toEqual(['leasing']);
    expect(ids(choices.separated)).toEqual([
      'chantier-dupont',
      'carte-pro',
      'chantier-lyon',
    ]);
  });

  it('CA5: « Compte par défaut » never offers a separated account', () => {
    const choices = accountChoices(ACCOUNTS, { list: 'defaultAccount' });

    expect(ids(choices.own)).toEqual(['compte-courant']);
    expect(ids(choices.owe)).toEqual(['leasing']);
    expect(choices.separated).toEqual([]);
  });

  it('CA18: an archived account stays only as the stored choice, in its group', () => {
    const accounts = [
      { ...COMPTE_COURANT, archivedAt: ARCHIVED_AT },
      { ...CHANTIER_DUPONT, archivedAt: ARCHIVED_AT },
      CARTE_PRO,
      CHANTIER_LYON,
    ];

    const fresh = accountChoices(accounts, { list: 'account' });
    const stored = accountChoices(accounts, {
      list: 'account',
      selectedId: 'chantier-dupont',
    });
    const storedBudget = accountChoices(accounts, {
      list: 'account',
      selectedId: 'compte-courant',
    });

    expect(ids(fresh.own)).toEqual([]);
    expect(ids(fresh.separated)).toEqual(['carte-pro', 'chantier-lyon']);
    expect(ids(stored.separated)).toEqual([
      'chantier-dupont',
      'carte-pro',
      'chantier-lyon',
    ]);
    expect(ids(storedBudget.own)).toEqual(['compte-courant']);
  });
});

describe('accountChoices for the comparison (PUL-391)', () => {
  // The ticket's data set, the same in AccountSidesTests.swift, plus a
  // separated debt, an archived separated account, a separated account in EUR
  // and a debt of the budget.
  const choice = (
    id: string,
    direction: Account['direction'],
    separatedFromBudget: boolean,
    {
      currency = 'CHF',
      archivedAt = null,
    }: Partial<Pick<Asset, 'currency' | 'archivedAt'>> = {},
  ) => ({
    ...account(id, direction, separatedFromBudget, archivedAt),
    currency,
  });
  const COMPARISON_ACCOUNTS = [
    choice('compte-pro', 'own', false),
    choice('chantier-dupont', 'own', true),
    choice('compte-commun', 'own', true),
    choice('carte-separee', 'owe', true),
    choice('chantier-archive', 'own', true, { archivedAt: ARCHIVED_AT }),
    choice('chantier-lyon', 'own', true, { currency: 'EUR' }),
    choice('leasing', 'owe', false),
  ];

  it('CA1, CA7: balance lines are the budget accounts; « Choisir » the separated own ones, active, in the budget currency', () => {
    const choices = accountChoices(COMPARISON_ACCOUNTS, {
      list: 'reconcile',
      currency: 'CHF',
    });

    expect(ids(choices.own)).toEqual(['compte-pro']);
    expect(ids(choices.owe)).toEqual(['leasing']);
    expect(ids(choices.separated)).toEqual([
      'chantier-dupont',
      'compte-commun',
    ]);
  });
});

describe('isAccountOffered', () => {
  it('offers a separated account to « Compte » only, an archived one only when stored', () => {
    const archived = [{ ...CHANTIER_DUPONT, archivedAt: ARCHIVED_AT }];

    expect(
      isAccountOffered(ACCOUNTS, { list: 'account' }, 'chantier-dupont'),
    ).toBe(true);
    expect(
      isAccountOffered(ACCOUNTS, { list: 'defaultAccount' }, 'chantier-dupont'),
    ).toBe(false);
    expect(
      isAccountOffered(archived, { list: 'account' }, 'chantier-dupont'),
    ).toBe(false);
    expect(
      isAccountOffered(
        archived,
        { list: 'account', selectedId: 'chantier-dupont' },
        'chantier-dupont',
      ),
    ).toBe(true);
  });
});

describe('movementSide', () => {
  const separated = separatedAccountIds(ACCOUNTS);
  const lineAccountIds = new Map<string, string | null>([
    ['carreleur', 'chantier-dupont'],
    ['salaire', 'compte-courant'],
    ['libre', null],
  ]);

  it('CA14: a movement without an account stays in the budget', () => {
    expect(movementSide({ accountId: null }, separated, lineAccountIds)).toBe(
      'budget',
    );
  });

  it('puts a movement on a separated account apart', () => {
    expect(
      movementSide({ accountId: 'chantier-dupont' }, separated, lineAccountIds),
    ).toBe('separated');
    expect(
      movementSide({ accountId: 'compte-courant' }, separated, lineAccountIds),
    ).toBe('budget');
  });

  it('CA12: a real follows the account of its prévision', () => {
    expect(
      movementSide(
        { accountId: null, budgetLineId: 'carreleur' },
        separated,
        lineAccountIds,
      ),
    ).toBe('separated');
    expect(
      movementSide(
        { accountId: null, budgetLineId: 'salaire' },
        separated,
        lineAccountIds,
      ),
    ).toBe('budget');
  });

  it('a real whose prévision is gone takes its own account', () => {
    expect(
      movementSide(
        { accountId: 'chantier-dupont', budgetLineId: 'removed' },
        separated,
        lineAccountIds,
      ),
    ).toBe('separated');
    expect(
      movementSide(
        { accountId: 'compte-courant', budgetLineId: 'removed' },
        separated,
        lineAccountIds,
      ),
    ).toBe('budget');
  });

  it('a real whose prévision is known follows the prévision, not its own account', () => {
    expect(
      movementSide(
        { accountId: 'chantier-dupont', budgetLineId: 'salaire' },
        separated,
        lineAccountIds,
      ),
    ).toBe('budget');
    expect(
      movementSide(
        { accountId: 'compte-courant', budgetLineId: 'carreleur' },
        separated,
        lineAccountIds,
      ),
    ).toBe('separated');
  });

  it('a real attached to a prévision without account stays in the budget, even when it carries a separated account', () => {
    expect(
      movementSide(
        { accountId: 'chantier-dupont', budgetLineId: 'libre' },
        separated,
        lineAccountIds,
      ),
    ).toBe('budget');
  });
});

describe('splitBySide', () => {
  const salaire = { id: 'salaire', accountId: 'compte-courant' };
  const carreleur = { id: 'carreleur', accountId: 'chantier-dupont' };
  const carreleurReal = {
    id: 'carreleur-real',
    accountId: null,
    budgetLineId: 'carreleur',
  };
  const menuisier = { id: 'menuisier', accountId: 'chantier-dupont' };
  const courses = { id: 'courses', accountId: null };

  it('CA11: gives each separated account its movements, reals with their prévision', () => {
    const { budget, separated } = splitBySide(
      [salaire, carreleur],
      [carreleurReal, menuisier, courses],
      separatedAccountIds(ACCOUNTS),
    );

    expect(budget).toEqual({ budgetLines: [salaire], transactions: [courses] });
    expect([...separated.keys()]).toEqual(['chantier-dupont']);
    expect(separated.get('chantier-dupont')).toEqual({
      budgetLines: [carreleur],
      transactions: [carreleurReal, menuisier],
    });
  });

  it('CA21: splits template lines the same way', () => {
    const assurance = { id: 'assurance', accountId: 'chantier-dupont' };

    const { budget, separated } = splitBySide(
      [salaire, assurance],
      [],
      separatedAccountIds(ACCOUNTS),
    );

    expect(budget.budgetLines).toEqual([salaire]);
    expect(separated.get('chantier-dupont')?.budgetLines).toEqual([assurance]);
  });

  it('a real attached to a prévision without account stays in the budget, even when it carries a separated account', () => {
    const libre = { id: 'libre', accountId: null };
    const libreReal = {
      id: 'libre-real',
      accountId: 'chantier-dupont',
      budgetLineId: 'libre',
    };

    const { budget, separated } = splitBySide(
      [libre],
      [libreReal],
      separatedAccountIds(ACCOUNTS),
    );

    expect(budget).toEqual({ budgetLines: [libre], transactions: [libreReal] });
    expect(separated.size).toBe(0);
  });

  it('returns the lists unchanged without a separated account', () => {
    const lines = [carreleur, salaire];
    const transactions = [menuisier, carreleurReal, courses];

    const { budget, separated } = splitBySide(
      lines,
      transactions,
      separatedAccountIds([COMPTE_COURANT, LEASING]),
    );

    expect(budget).toEqual({ budgetLines: lines, transactions });
    expect(separated.size).toBe(0);
  });
});

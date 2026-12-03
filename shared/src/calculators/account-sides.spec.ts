import { describe, expect, it } from 'vitest';

import type { Asset } from '../../schemas.js';
import {
  accountChoices,
  accountsHeldOn,
  counterpartLabel,
  isAccountOffered,
  keptCounterpart,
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
  return {
    id,
    name: id,
    direction,
    separatedFromBudget,
    archivedAt,
    currency: 'CHF',
  };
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

// PUL-392: the accounts « d'en face », the same cases in AccountSidesTests.swift.
describe('counterpart lists', () => {
  const COURANT = account('compte-courant', 'own', false);
  const LIVRET = account('livret', 'own', false);
  const CHANTIER = account('chantier-dupont', 'own', true);
  const COMMUN = account('compte-commun', 'own', true);
  const CREDIT = account('credit-auto', 'owe', false);
  const PRET = account('pret-dupont', 'owe', true);
  const ANCIEN = account('ancien-commun', 'own', true, ARCHIVED_AT);
  const BOOK = [COURANT, LIVRET, CHANTIER, COMMUN, CREDIT, PRET, ANCIEN];

  const lists = (
    kind: 'expense' | 'saving' | 'income',
    accountId: string | null,
    selectedId?: string,
    accounts: Account[] = BOOK,
  ) => {
    const choices = accountChoices(accounts, {
      list: 'counterpart',
      kind,
      accountId,
      selectedId,
    });
    return {
      own: ids(choices.own),
      owe: ids(choices.owe),
      separated: ids(choices.separated),
      label: counterpartLabel(kind, choices),
    };
  };

  it.each(['compte-courant', null])(
    'CA1: a Dépense on %s offers debts and separated accounts, never a budget own',
    (accountId) => {
      expect(lists('expense', accountId)).toEqual({
        own: [],
        owe: ['credit-auto'],
        separated: ['chantier-dupont', 'compte-commun', 'pret-dupont'],
        label: 'paidInto',
      });
    },
  );

  it('CA2: an Épargne and a Revenu offer my own accounts, budget then separated, never the « Compte » itself', () => {
    const separated = ['chantier-dupont', 'compte-commun'];

    expect(lists('saving', 'compte-courant')).toEqual({
      own: ['livret'],
      owe: [],
      separated,
      label: 'paidInto',
    });
    expect(lists('income', 'livret')).toEqual({
      own: ['compte-courant'],
      owe: [],
      separated,
      label: 'drawnFrom',
    });
  });

  it('CA2: the « Compte » is not offered even when it is the chosen counterpart', () => {
    expect(lists('saving', 'compte-courant', 'compte-courant').own).toEqual([
      'livret',
    ]);
  });

  it('CA2: the counterpart is not offered as « Compte »', () => {
    const account = (linkedId: string | null) =>
      ids(accountChoices(BOOK, { list: 'account', linkedId }).own);

    expect(account('compte-courant')).toEqual(['livret']);
    expect(account(null)).toEqual(['compte-courant', 'livret']);
  });

  it('CA3: on a separated « Compte », a Dépense keeps its debts only, the others nothing', () => {
    expect(lists('expense', 'chantier-dupont')).toEqual({
      own: [],
      owe: ['credit-auto'],
      separated: ['pret-dupont'],
      label: 'repaid',
    });
    for (const kind of ['saving', 'income'] as const) {
      expect(lists(kind, 'chantier-dupont')).toMatchObject({
        own: [],
        owe: [],
        separated: [],
      });
    }
  });

  it('repays a debt when no active separated own account exists', () => {
    expect(
      lists('expense', 'compte-courant', undefined, [
        COURANT,
        LIVRET,
        CREDIT,
        ANCIEN,
      ]),
    ).toEqual({
      own: [],
      owe: ['credit-auto'],
      separated: [],
      label: 'repaid',
    });
  });

  it('CA14: the chosen account stays in the group of its side, archived or back in the budget', () => {
    const backInBudget = { ...COMMUN, separatedFromBudget: false };
    const book = [
      COURANT,
      LIVRET,
      CHANTIER,
      backInBudget,
      CREDIT,
      PRET,
      ANCIEN,
    ];

    expect(lists('expense', 'compte-courant', 'compte-commun', book)).toEqual({
      own: ['compte-commun'],
      owe: ['credit-auto'],
      separated: ['chantier-dupont', 'pret-dupont'],
      label: 'paidInto',
    });
    expect(
      lists('expense', 'compte-courant', 'ancien-commun').separated,
    ).toEqual([
      'chantier-dupont',
      'compte-commun',
      'pret-dupont',
      'ancien-commun',
    ]);
  });

  it('CA3: a Revenu drawn from an own account freezes the « Compte » list on the budget side', () => {
    const request = (counterpartId?: string) =>
      ids(
        accountChoices(BOOK, {
          list: 'account',
          selectedId: 'compte-courant',
          counterpartId,
        }).separated,
      );

    expect(request('chantier-dupont')).toEqual([]);
    expect(request('livret')).toEqual([]);
    expect(request('credit-auto')).toEqual([
      'chantier-dupont',
      'compte-commun',
      'pret-dupont',
    ]);
    expect(request()).toEqual([
      'chantier-dupont',
      'compte-commun',
      'pret-dupont',
    ]);
    expect(
      ids(
        accountChoices(BOOK, {
          list: 'account',
          selectedId: 'compte-commun',
          counterpartId: 'chantier-dupont',
        }).separated,
      ),
    ).toEqual(['compte-commun']);
  });

  describe('keptCounterpart', () => {
    const kept = (
      from: Parameters<typeof keptCounterpart>[1]['from'],
      to: Parameters<typeof keptCounterpart>[1]['to'],
      stored: Parameters<typeof keptCounterpart>[1]['stored'] = null,
    ) => keptCounterpart(BOOK, { from, to, stored });

    it('keeps what the new list still offers', () => {
      expect(
        kept(
          { kind: 'expense', counterpartId: 'compte-commun' },
          { kind: 'saving', accountId: 'compte-courant' },
        ),
      ).toBe('compte-commun');
      expect(
        kept(
          { kind: 'saving', counterpartId: 'compte-commun' },
          { kind: 'expense', accountId: 'compte-courant' },
        ),
      ).toBe('compte-commun');
    });

    it('clears what it no longer offers, and everything across a Revenu', () => {
      expect(
        kept(
          { kind: 'expense', counterpartId: 'credit-auto' },
          { kind: 'saving', accountId: 'compte-courant' },
        ),
      ).toBeNull();
      expect(
        kept(
          { kind: 'saving', counterpartId: 'livret' },
          { kind: 'income', accountId: 'compte-courant' },
        ),
      ).toBeNull();
      expect(
        kept(
          { kind: 'income', counterpartId: 'chantier-dupont' },
          { kind: 'expense', accountId: 'compte-courant' },
        ),
      ).toBeNull();
    });

    it('clears an own account when the « Compte » goes separated, but keeps a debt', () => {
      expect(
        kept(
          { kind: 'saving', counterpartId: 'compte-commun' },
          { kind: 'saving', accountId: 'chantier-dupont' },
        ),
      ).toBeNull();
      expect(
        kept(
          { kind: 'expense', counterpartId: 'credit-auto' },
          { kind: 'expense', accountId: 'chantier-dupont' },
        ),
      ).toBe('credit-auto');
    });

    it('gives back the stored one on the stored nature and « Compte »', () => {
      expect(
        kept(
          { kind: 'expense', counterpartId: null },
          { kind: 'expense', accountId: 'compte-courant' },
          {
            kind: 'expense',
            accountId: 'compte-courant',
            counterpartId: 'compte-commun',
          },
        ),
      ).toBe('compte-commun');
    });

    it('keeps a Revenu origin on the same nature', () => {
      expect(
        kept(
          { kind: 'income', counterpartId: 'chantier-dupont' },
          { kind: 'income', accountId: 'livret' },
        ),
      ).toBe('chantier-dupont');
    });

    it('keeps a frozen Revenu origin on an archived account when the « Compte » changes', () => {
      expect(
        kept(
          { kind: 'income', counterpartId: 'ancien-commun' },
          { kind: 'income', accountId: 'livret' },
          {
            kind: 'income',
            accountId: 'chantier-dupont',
            counterpartId: 'ancien-commun',
          },
        ),
      ).toBe('ancien-commun');
    });

    it('drops a frozen Revenu origin when the « Compte » goes separated', () => {
      expect(
        kept(
          { kind: 'income', counterpartId: 'ancien-commun' },
          { kind: 'income', accountId: 'chantier-dupont' },
          {
            kind: 'income',
            accountId: 'livret',
            counterpartId: 'ancien-commun',
          },
        ),
      ).toBeNull();
    });
  });
});

describe('« Son argent est sur » (PUL-388)', () => {
  // Shared case set of the plan, the same in AccountSidesTests.swift.
  type Holder = SideAccount & Pick<Asset, 'holdingAccountId'>;
  const holder = (
    id: string,
    direction: Holder['direction'],
    separatedFromBudget: boolean,
    {
      currency = 'CHF',
      archivedAt = null,
      holdingAccountId = null,
    }: Partial<
      Pick<Holder, 'currency' | 'archivedAt' | 'holdingAccountId'>
    > = {},
  ): Holder => ({
    id,
    direction,
    separatedFromBudget,
    currency,
    archivedAt,
    holdingAccountId,
  });
  const COMPTE_PRO = holder('compte-pro', 'own', false);
  const REVOLUT = holder('revolut', 'own', false);
  const LIVRET_EUR = holder('livret-eur', 'own', false, { currency: 'EUR' });
  const CARTE = holder('carte', 'owe', false);
  const ANCIEN = holder('ancien-compte', 'own', false, {
    archivedAt: ARCHIVED_AT,
  });
  const CHANTIER = holder('chantier-dupont', 'own', true, {
    holdingAccountId: 'compte-pro',
  });
  const COMMUN = holder('compte-commun', 'own', true);
  const ALL = [
    COMPTE_PRO,
    REVOLUT,
    LIVRET_EUR,
    CARTE,
    ANCIEN,
    CHANTIER,
    COMMUN,
  ];
  const ids = (accounts: readonly Holder[]) => accounts.map(({ id }) => id);
  const holders = (
    request: Omit<
      Extract<Parameters<typeof accountChoices>[1], { list: 'holdingAccount' }>,
      'list'
    >,
  ) => accountChoices(ALL, { list: 'holdingAccount', ...request });

  it('lists the budget own accounts in the currency for a separated account', () => {
    const choices = holders({ accountId: 'chantier-dupont', currency: 'CHF' });

    expect(ids(choices.own)).toEqual(['compte-pro', 'revolut']);
    expect(choices.owe).toEqual([]);
    expect(choices.separated).toEqual([]);
    expect(
      ids(holders({ accountId: 'chantier-dupont', currency: 'EUR' }).own),
    ).toEqual(['livret-eur']);
  });

  it('never offers the account itself', () => {
    expect(
      ids(holders({ accountId: 'compte-pro', currency: 'CHF' }).own),
    ).toEqual(['revolut']);
  });

  it('lists the same accounts at the creation, with no account yet', () => {
    expect(ids(holders({ currency: 'CHF' }).own)).toEqual([
      'compte-pro',
      'revolut',
    ]);
  });

  it('adds an archived account only when it is already the chosen one', () => {
    expect(
      ids(
        holders({
          accountId: 'chantier-dupont',
          currency: 'CHF',
          selectedId: 'ancien-compte',
        }).own,
      ),
    ).toEqual(['compte-pro', 'revolut', 'ancien-compte']);
  });

  it('accountsHeldOn: the separated accounts whose money is on the holder', () => {
    expect(ids(accountsHeldOn(ALL, ['compte-pro']))).toEqual([
      'chantier-dupont',
    ]);
    expect(accountsHeldOn(ALL, ['revolut'])).toEqual([]);
  });

  it('accountsHeldOn: ignores an archived account and one back in the budget', () => {
    const archived = { ...CHANTIER, archivedAt: ARCHIVED_AT };
    const backInBudget = { ...CHANTIER, separatedFromBudget: false };

    expect(accountsHeldOn([archived], ['compte-pro'])).toEqual([]);
    expect(accountsHeldOn([backInBudget], ['compte-pro'])).toEqual([]);
  });
});

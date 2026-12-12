import { describe, expect, it } from 'vitest';

import type { BudgetLine, TemplateLine, Transaction } from '../../schemas.js';
import { separatedAccountIds } from './account-sides.js';
import { retainedMoves } from './account-value.js';
import {
  movementEffect,
  templateLineEffect,
  type EffectAccount,
  type EffectItem,
  type MovementEffectInput,
} from './movement-effect.js';

// The ticket's data set (PUL-389), the same in MovementEffectTests.swift: we
// are on 12 November, every account was last entered on 1 November, and the
// November budget holds a Salaire of 6 000 on Compte courant.
const ENTRY = '2026-11-01T08:00:00.000Z';
const CHECKED = '2026-11-12T09:00:00.000Z';
const NOW = '2026-11-12T10:00:00.000Z';

function account(
  id: string,
  name: string,
  overrides: Partial<EffectAccount> = {},
): EffectAccount {
  return {
    id,
    name,
    direction: 'own',
    currency: 'CHF',
    separatedFromBudget: true,
    archivedAt: null,
    latestValue: 0,
    latestRecordedAt: ENTRY,
    ...overrides,
  };
}

const COMPTE_COURANT = account('compte-courant', 'Compte courant', {
  separatedFromBudget: false,
  latestValue: 5000,
});
const CHANTIER_DUPONT = account('chantier-dupont', 'Chantier Dupont', {
  latestValue: 20000,
});
const CARTE_PRO = account('carte-pro', 'Carte pro', { direction: 'owe' });
const CHANTIER_LYON = account('chantier-lyon', 'Chantier Lyon', {
  currency: 'EUR',
  latestValue: 1000,
});
const PRET = account('pret', 'Prêt', {
  direction: 'owe',
  separatedFromBudget: false,
  latestValue: 200,
});
const ACCOUNTS = [COMPTE_COURANT, CHANTIER_DUPONT, CARTE_PRO, CHANTIER_LYON];
// 1 CHF = 1.05 EUR
const RATES = { EUR: 1 / 1.05 };

function line(id: string, overrides: Partial<BudgetLine>): BudgetLine {
  return {
    id,
    budgetId: 'novembre',
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    accountId: null,
    name: id,
    amount: 0,
    kind: 'expense',
    recurrence: 'one_off',
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: ENTRY,
    updatedAt: ENTRY,
    ...overrides,
  };
}

function real(id: string, overrides: Partial<Transaction>): Transaction {
  return {
    id,
    budgetId: 'novembre',
    budgetLineId: null,
    accountId: null,
    name: id,
    amount: 0,
    kind: 'expense',
    transactionDate: CHECKED,
    createdAt: CHECKED,
    updatedAt: CHECKED,
    checkedAt: CHECKED,
    ...overrides,
  };
}

const SALAIRE = line('salaire', {
  kind: 'income',
  amount: 6000,
  accountId: 'compte-courant',
});

/** The stored row as a form holds it. */
function stored(row: BudgetLine | Transaction): EffectItem {
  const isLine = 'recurrence' in row;
  return {
    type: isLine ? 'budgetLine' : 'transaction',
    id: row.id,
    kind: row.kind,
    amount: row.amount,
    accountId: row.accountId ?? null,
    assetId: row.assetId ?? null,
    budgetLineId: isLine ? null : row.budgetLineId,
    checkedAt: row.checkedAt,
  };
}

function expense(
  amount: number,
  accountId: string | null,
  checkedAt: string | null = CHECKED,
): EffectItem {
  return { type: 'transaction', kind: 'expense', amount, accountId, checkedAt };
}

function effect(
  overrides: Partial<MovementEffectInput> & {
    lines?: BudgetLine[];
    reals?: Transaction[];
  },
) {
  const { lines = [], reals = [], ...input } = overrides;
  const accounts = input.accounts ?? ACCOUNTS;
  return movementEffect({
    ledger: {
      budgetLines: [SALAIRE, ...lines],
      transactions: reals,
      rollover: 0,
    },
    separatedIds: separatedAccountIds(accounts),
    accounts,
    rates: RATES,
    baseCurrency: 'CHF',
    before: null,
    after: null,
    now: NOW,
    ...input,
  });
}

const UNMOVED = { before: 6000, after: 6000, delta: 0 };

describe('movementEffect', () => {
  it('CA24: Courses 80 on Compte courant lowers the disponible, no account line', () => {
    expect(effect({ after: expense(80, 'compte-courant') })).toEqual({
      available: { before: 6000, after: 5920, delta: -80 },
      accounts: [],
      onceChecked: false,
    });
  });

  it('CA24: on Chantier Dupont, only the account moves', () => {
    expect(effect({ after: expense(80, 'chantier-dupont') })).toEqual({
      available: UNMOVED,
      accounts: [
        {
          accountId: 'chantier-dupont',
          name: 'Chantier Dupont',
          direction: 'own',
          currency: 'CHF',
          before: 20000,
          after: 19920,
        },
      ],
      onceChecked: false,
    });
  });

  it('CA25: an unchecked Carreleur announces the account once checked', () => {
    const result = effect({
      after: {
        type: 'budgetLine',
        kind: 'expense',
        amount: 3000,
        accountId: 'chantier-dupont',
        checkedAt: null,
      },
    });

    expect(result?.available).toEqual(UNMOVED);
    expect(result?.onceChecked).toBe(true);
    expect(
      result?.accounts.map(({ before, after }) => [before, after]),
    ).toEqual([[20000, 17000]]);
  });

  it('CA27: moving Menuisier to Compte courant moves the disponible and both accounts', () => {
    const menuisier = real('menuisier', {
      amount: 5000,
      accountId: 'chantier-dupont',
    });

    const result = effect({
      reals: [menuisier],
      accounts: [
        COMPTE_COURANT,
        { ...CHANTIER_DUPONT, latestValue: 15000 },
        CARTE_PRO,
        CHANTIER_LYON,
      ],
      before: stored(menuisier),
      after: { ...stored(menuisier), accountId: 'compte-courant' },
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 1000,
      delta: -5000,
    });
    expect(
      result?.accounts.map(({ name, before, after }) => [name, before, after]),
    ).toEqual([
      ['Compte courant', 5000, 0],
      ['Chantier Dupont', 15000, 20000],
    ]);
  });

  it('CA12: a real of 1 000 attached to Carreleur moves Chantier Dupont only', () => {
    const carreleur = line('carreleur', {
      amount: 3000,
      accountId: 'chantier-dupont',
    });

    const result = effect({
      lines: [carreleur],
      after: {
        ...expense(1000, null),
        budgetLineId: 'carreleur',
      },
    });

    expect(result?.available).toEqual(UNMOVED);
    expect(result?.onceChecked).toBe(false);
    expect(
      result?.accounts.map(({ before, after }) => [before, after]),
    ).toEqual([[20000, 19000]]);
  });

  it('CA15: Charpente 25 000 overdraws Chantier Dupont', () => {
    const result = effect({ after: expense(25000, 'chantier-dupont') });

    expect(result?.available).toEqual(UNMOVED);
    expect(result?.accounts.map(({ after }) => after)).toEqual([-5000]);
  });

  it('CA17: Chantier Lyon reads in its own currency', () => {
    const result = effect({ after: expense(200, 'chantier-lyon') });

    expect(result?.accounts).toEqual([
      expect.objectContaining({ currency: 'EUR', before: 1000, after: 790 }),
    ]);
  });

  it('CA16: a debt shows what remains due', () => {
    const result = effect({ after: expense(300, 'carte-pro') });

    expect(result?.accounts).toEqual([
      expect.objectContaining({ direction: 'owe', before: 0, after: 300 }),
    ]);
  });

  it('CA29: deleting a checked Carreleur gives its 3 000 back to Chantier Dupont', () => {
    const carreleur = line('carreleur', {
      amount: 3000,
      accountId: 'chantier-dupont',
      checkedAt: CHECKED,
    });

    const result = effect({
      lines: [carreleur],
      accounts: [COMPTE_COURANT, { ...CHANTIER_DUPONT, latestValue: 17000 }],
      before: stored(carreleur),
    });

    expect(result?.available).toEqual(UNMOVED);
    expect(
      result?.accounts.map(({ before, after }) => [before, after]),
    ).toEqual([[17000, 20000]]);
  });

  it('CA27: an edit that changes nothing, or an amount of 0, announces nothing', () => {
    const menuisier = real('menuisier', {
      amount: 5000,
      accountId: 'chantier-dupont',
    });

    expect(
      effect({
        reals: [menuisier],
        before: stored(menuisier),
        after: { ...stored(menuisier), checkedAt: NOW },
      }),
    ).toBeNull();
    expect(effect({ after: expense(0, 'chantier-dupont') })).toBeNull();
  });

  it('deleting a separated prévision leaves its real on the account', () => {
    const carreleur = line('carreleur', {
      amount: 3000,
      accountId: 'chantier-dupont',
    });
    const carreleurReal = real('carreleur-real', {
      amount: 1000,
      budgetLineId: 'carreleur',
    });

    const result = effect({
      lines: [carreleur],
      reals: [carreleurReal],
      accounts: [COMPTE_COURANT, { ...CHANTIER_DUPONT, latestValue: 19000 }],
      before: stored(carreleur),
    });

    expect(result?.available).toEqual(UNMOVED);
    expect(result?.accounts).toEqual([]);
  });

  it('flag off: a separated movement never counts in the disponible', () => {
    const result = effect({
      accounts: [],
      separatedIds: new Set(['chantier-dupont']),
      after: expense(80, 'chantier-dupont'),
    });

    expect(result).toEqual({
      available: UNMOVED,
      accounts: [],
      onceChecked: false,
    });
  });

  it('a repayment stops at 0 on the debt', () => {
    const result = effect({
      accounts: [COMPTE_COURANT, PRET],
      after: {
        type: 'budgetLine',
        kind: 'expense',
        amount: 300,
        accountId: 'compte-courant',
        assetId: 'pret',
        checkedAt: CHECKED,
      },
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 5700,
      delta: -300,
    });
    expect(
      result?.accounts.map(({ name, before, after }) => [name, before, after]),
    ).toEqual([
      ['Compte courant', 5000, 4700],
      ['Prêt', 200, 0],
    ]);
  });

  // Known limit: the floor already absorbed 100 of the 300, so the saved value
  // will be 200 while the effect announces 300.
  it('removing a repayment the floor absorbed overstates the debt', () => {
    const remboursement = line('remboursement', {
      amount: 300,
      accountId: 'compte-courant',
      assetId: 'pret',
      checkedAt: CHECKED,
    });

    const result = effect({
      lines: [remboursement],
      accounts: [
        { ...COMPTE_COURANT, latestValue: 4700 },
        { ...PRET, latestValue: 0 },
      ],
      before: stored(remboursement),
    });

    expect(
      result?.accounts.map(({ name, before, after }) => [name, before, after]),
    ).toEqual([
      ['Compte courant', 4700, 5000],
      ['Prêt', 0, 300],
    ]);
  });

  it('a movement checked before the last entry does not move the account', () => {
    const menuisier = real('menuisier', {
      amount: 5000,
      accountId: 'chantier-dupont',
      checkedAt: '2026-11-05T09:00:00.000Z',
    });

    const result = effect({
      reals: [menuisier],
      accounts: [
        {
          ...CHANTIER_DUPONT,
          latestValue: 15000,
          latestRecordedAt: '2026-11-10T08:00:00.000Z',
        },
      ],
      before: stored(menuisier),
      after: { ...stored(menuisier), amount: 6000 },
    });

    expect(result?.available).toEqual(UNMOVED);
    expect(result?.accounts).toEqual([]);
  });

  it('shows no line for an archived account or a currency without rate', () => {
    const archived = effect({
      accounts: [{ ...CHANTIER_DUPONT, archivedAt: ENTRY }],
      after: expense(80, 'chantier-dupont'),
    });
    const noRate = effect({ rates: {}, after: expense(200, 'chantier-lyon') });

    expect(archived?.accounts).toEqual([]);
    expect(noRate?.accounts).toEqual([]);
  });
});

describe('templateLineEffect', () => {
  const salaire = {
    id: 'salaire',
    kind: 'income',
    amount: 6000,
    accountId: 'compte-courant',
  } as TemplateLine;

  it('CA28: Assurance chantier leaves the starting disponible unchanged', () => {
    const assurance = {
      kind: 'expense' as const,
      amount: 200,
      accountId: 'chantier-dupont',
    };

    expect(
      templateLineEffect({
        lines: [salaire],
        separatedIds: new Set(['chantier-dupont']),
        before: null,
        after: assurance,
      }),
    ).toEqual(UNMOVED);
    expect(
      templateLineEffect({
        lines: [salaire],
        separatedIds: new Set(['chantier-dupont']),
        before: null,
        after: { ...assurance, accountId: 'compte-courant' },
      }),
    ).toEqual({ before: 6000, after: 5800, delta: -200 });
  });
});

// PUL-392: a prévision with an account « d'en face ». The accounts come in
// alphabetical order, so the order of the lines comes from the calculation.
describe("movementEffect with an account « d'en face »", () => {
  const book = (overrides: Record<string, Partial<EffectAccount>> = {}) => [
    account('chantier-dupont', 'Chantier Dupont', {
      latestValue: 20000,
      ...overrides['chantier-dupont'],
    }),
    account('compte-commun', 'Compte commun', {
      latestValue: 4000,
      ...overrides['compte-commun'],
    }),
    COMPTE_COURANT,
    account('credit-auto', 'Crédit auto', {
      direction: 'owe',
      separatedFromBudget: false,
      latestValue: 12000,
    }),
    account('livret', 'Livret', {
      separatedFromBudget: false,
      latestValue: 10000,
    }),
  ];

  const prevision = (
    kind: EffectItem['kind'],
    amount: number,
    assetId: string,
  ): EffectItem => ({
    type: 'budgetLine',
    kind,
    amount,
    accountId: 'compte-courant',
    assetId,
    checkedAt: null,
  });

  const shown = (result: ReturnType<typeof effect>) =>
    result?.accounts.map(({ name, before, after }) => [name, before, after]);

  it('CA4: a Dépense 1 500 « Versée sur » Compte commun lowers the budget and raises the account', () => {
    const result = effect({
      accounts: book(),
      after: prevision('expense', 1500, 'compte-commun'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 4500,
      delta: -1500,
    });
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 3500],
      ['Compte commun', 4000, 5500],
    ]);
  });

  it('CA4: a Loyer paid from the account it was versée on leaves the budget alone', () => {
    const versee = line('versee', {
      amount: 1500,
      accountId: 'compte-courant',
      assetId: 'compte-commun',
      checkedAt: CHECKED,
    });
    const result = effect({
      lines: [versee],
      accounts: book({
        'compte-commun': {
          latestValue: 5500,
          latestRecordedAt: '2026-11-12T09:30:00.000Z',
        },
      }),
      after: expense(2400, 'compte-commun', null),
    });

    expect(result?.available).toEqual({ before: 4500, after: 4500, delta: 0 });
    expect(shown(result)).toEqual([['Compte commun', 5500, 3100]]);
  });

  it('CA6: an Épargne 2 000 toward Chantier Dupont leaves the budget', () => {
    const result = effect({
      accounts: book(),
      after: prevision('saving', 2000, 'chantier-dupont'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 4000,
      delta: -2000,
    });
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 3000],
      ['Chantier Dupont', 20000, 22000],
    ]);
  });

  it('CA7: a Revenu 3 000 drawn from Chantier Dupont reads origin first', () => {
    const result = effect({
      accounts: book(),
      after: prevision('income', 3000, 'chantier-dupont'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 9000,
      delta: 3000,
    });
    expect(shown(result)).toEqual([
      ['Chantier Dupont', 20000, 17000],
      ['Compte courant', 5000, 8000],
    ]);
  });

  it('CA8: a Dépense that lifts an overdrawn account to 0', () => {
    const result = effect({
      accounts: book({ 'chantier-dupont': { latestValue: -5000 } }),
      after: prevision('expense', 5000, 'chantier-dupont'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 1000,
      delta: -5000,
    });
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 0],
      ['Chantier Dupont', -5000, 0],
    ]);
  });

  it('CA11: an Épargne 500 toward Livret', () => {
    const result = effect({
      accounts: book(),
      after: prevision('saving', 500, 'livret'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 5500,
      delta: -500,
    });
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 4500],
      ['Livret', 10000, 10500],
    ]);
  });

  it('CA12: a Dépense 400 repaying Crédit auto', () => {
    const result = effect({
      accounts: book(),
      after: prevision('expense', 400, 'credit-auto'),
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 5600,
      delta: -400,
    });
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 4600],
      ['Crédit auto', 12000, 11600],
    ]);
  });

  it('PUL-396: a free saving 4 500 from Compte courant to Chantier Dupont lowers disponible and moves both accounts', () => {
    const result = effect({
      accounts: book(),
      after: {
        type: 'transaction',
        kind: 'saving',
        amount: 4500,
        accountId: 'compte-courant',
        assetId: 'chantier-dupont',
        checkedAt: CHECKED,
      },
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 1500,
      delta: -4500,
    });
    expect(result?.onceChecked).toBe(false);
    expect(shown(result)).toEqual([
      ['Compte courant', 5000, 500],
      ['Chantier Dupont', 20000, 24500],
    ]);
  });

  it('PUL-396: a free income 2 000 drawn from Chantier Dupont to Compte courant raises disponible and reads origin first', () => {
    const result = effect({
      accounts: book(),
      after: {
        type: 'transaction',
        kind: 'income',
        amount: 2000,
        accountId: 'compte-courant',
        assetId: 'chantier-dupont',
        checkedAt: CHECKED,
      },
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 8000,
      delta: 2000,
    });
    expect(result?.onceChecked).toBe(false);
    expect(shown(result)).toEqual([
      ['Chantier Dupont', 20000, 18000],
      ['Compte courant', 5000, 7000],
    ]);
  });

  it('PUL-396: a free saving 500 with accountId null and assetId Chantier Dupont moves Chantier Dupont in movementEffect and retainedMoves', () => {
    const result = effect({
      accounts: book(),
      after: {
        type: 'transaction',
        kind: 'saving',
        amount: 500,
        accountId: null,
        assetId: 'chantier-dupont',
        checkedAt: CHECKED,
      },
    });

    expect(result?.available).toEqual({
      before: 6000,
      after: 5500,
      delta: -500,
    });
    expect(shown(result)).toEqual([['Chantier Dupont', 20000, 20500]]);

    const moves = retainedMoves(
      CHANTIER_DUPONT,
      2_000_000,
      {
        lines: [],
        freeMovements: [
          {
            id: 'tx-no-account',
            name: 'Versement',
            accountId: null,
            assetId: 'chantier-dupont',
            kind: 'saving',
            amount: 500,
            checkedAt: CHECKED,
          },
        ],
      },
      1,
      Date.parse(ENTRY),
    );
    expect(moves).toEqual([
      {
        sourceId: 'tx-no-account',
        name: 'Versement',
        at: Date.parse(CHECKED),
        cents: 50_000,
      },
    ]);
  });

  it('PUL-396: deleting a prévision carrying accountId and assetId leaves its checked real on both accounts', () => {
    const epargne = line('epargne', {
      kind: 'saving',
      amount: 2000,
      accountId: 'compte-courant',
      assetId: 'chantier-dupont',
      checkedAt: null,
    });
    const epargneReal = real('epargne-real', {
      kind: 'saving',
      amount: 1000,
      budgetLineId: 'epargne',
    });

    const result = effect({
      lines: [epargne],
      reals: [epargneReal],
      accounts: book({
        'compte-courant': { latestValue: 4000 },
        'chantier-dupont': { latestValue: 21000 },
      }),
      before: stored(epargne),
    });

    expect(result?.available).toEqual({
      before: 4000,
      after: 5000,
      delta: 1000,
    });
    expect(result?.accounts).toEqual([]);
  });

  it('PUL-396: deleting a planned goal withdrawal « tiré de » Chantier Dupont frees its real without the counterpart, like the trigger', () => {
    const retrait = line('retrait', {
      kind: 'income',
      amount: 500,
      accountId: 'compte-courant',
      assetId: 'chantier-dupont',
    });
    const retraitReal = real('retrait-real', {
      kind: 'income',
      amount: 500,
      budgetLineId: 'retrait',
      sourceSavingsGoalId: 'goal-voyage',
    });

    const result = effect({
      lines: [retrait],
      reals: [retraitReal],
      accounts: book({
        'compte-courant': { latestValue: 4000 },
        'chantier-dupont': { latestValue: 21000 },
      }),
      before: stored(retrait),
    });

    // The server leaves the freed withdrawal on Compte courant only: the 500 is
    // no longer drawn from Chantier Dupont.
    expect(
      result?.accounts.map(({ name, before, after }) => ({
        name,
        before,
        after,
      })),
    ).toEqual([{ name: 'Chantier Dupont', before: 21000, after: 21500 }]);
  });
});

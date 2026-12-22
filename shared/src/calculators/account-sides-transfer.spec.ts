import { describe, expect, it } from 'vitest';

import type { SupportedCurrency } from '../../schemas.js';
import {
  accountChoices,
  isAccountOffered,
  isCrossSideTransfer,
  keptTransferTo,
  nameStartsWithVowel,
  offersBudgetFunding,
  offersTransfer,
  transferToHint,
  type SideAccount,
} from './account-sides.js';

// The transfer data set of PUL-393, the same in AccountSidesTransferTests.swift.
type Account = SideAccount & { name: string };

function account(
  id: string,
  direction: Account['direction'],
  separatedFromBudget: boolean,
  currency: SupportedCurrency = 'CHF',
  archivedAt: string | null = null,
): Account {
  return {
    id,
    name: id,
    direction,
    separatedFromBudget,
    currency,
    archivedAt,
  };
}

const COMPTE_COURANT = account('compte-courant', 'own', false);
const REVOLUT = account('revolut', 'own', false);
const CHANTIER_DUPONT = account('chantier-dupont', 'own', true);
const CHANTIER_MARTIN = account('chantier-martin', 'own', true);
const CHANTIER_LYON = account('chantier-lyon', 'own', true, 'EUR');
const CREDIT_AUTO = account('credit-auto', 'owe', false);
const ANCIEN = account(
  'ancien',
  'own',
  false,
  'CHF',
  '2026-11-30T08:00:00.000Z',
);
const ACCOUNTS = [
  COMPTE_COURANT,
  REVOLUT,
  CHANTIER_DUPONT,
  CHANTIER_MARTIN,
  CHANTIER_LYON,
  CREDIT_AUTO,
  ANCIEN,
];

const ids = (accounts: readonly Account[]) => accounts.map(({ id }) => id);
const without = (...removed: Account[]) =>
  ACCOUNTS.filter((account) => !removed.includes(account));

describe('offersTransfer', () => {
  it('CA1, CA7: offered on an active own with another active own in its currency', () => {
    const offered = ACCOUNTS.filter(({ id }) => offersTransfer(ACCOUNTS, id));

    expect(ids(offered)).toEqual([
      'compte-courant',
      'revolut',
      'chantier-dupont',
      'chantier-martin',
    ]);
  });

  it('CA5: either side counts, so the budget and the separated CHF accounts offer it', () => {
    const accounts = without(REVOLUT, CHANTIER_MARTIN);

    expect(offersTransfer(accounts, 'compte-courant')).toBe(true);
    expect(offersTransfer(accounts, 'chantier-dupont')).toBe(true);
  });
});

describe('accountChoices: transferFrom', () => {
  it('lists every active own, budget then separated, and no debt', () => {
    const choices = accountChoices(ACCOUNTS, { list: 'transferFrom' });

    expect(ids(choices.own)).toEqual(['compte-courant', 'revolut']);
    expect(ids(choices.separated)).toEqual([
      'chantier-dupont',
      'chantier-martin',
      'chantier-lyon',
    ]);
    expect(choices.owe).toEqual([]);
  });

  it('keeps an archived stored choice in its group', () => {
    const choices = accountChoices(ACCOUNTS, {
      list: 'transferFrom',
      selectedId: 'ancien',
    });

    expect(ids(choices.own)).toEqual(['compte-courant', 'revolut', 'ancien']);
  });
});

describe('accountChoices: transferTo', () => {
  it('CA4: from the budget lists the budget accounts of its currency only', () => {
    const request = { list: 'transferTo', fromId: 'compte-courant' } as const;
    const choices = accountChoices(ACCOUNTS, request);

    expect(ids(choices.own)).toEqual(['revolut']);
    expect(choices.separated).toEqual([]);
    expect(transferToHint(ACCOUNTS, 'compte-courant')).toEqual({
      kind: 'separatedNotOffered',
    });
  });

  it('CA5: with no other budget account, nothing is offered', () => {
    const accounts = without(REVOLUT);
    const choices = accountChoices(accounts, {
      list: 'transferTo',
      fromId: 'compte-courant',
    });

    expect([choices.own, choices.owe, choices.separated]).toEqual([[], [], []]);
    expect(transferToHint(accounts, 'compte-courant')).toEqual({
      kind: 'separatedNotOffered',
    });
  });

  it('CA6: from a separated account lists the other separated ones', () => {
    const choices = accountChoices(ACCOUNTS, {
      list: 'transferTo',
      fromId: 'chantier-dupont',
    });

    expect(ids(choices.separated)).toEqual(['chantier-martin']);
    expect(choices.own).toEqual([]);
    expect(transferToHint(ACCOUNTS, 'chantier-dupont')).toEqual({
      kind: 'budgetNotOffered',
    });
  });

  it('CA7: never crosses currencies', () => {
    const fromLyon = accountChoices(ACCOUNTS, {
      list: 'transferTo',
      fromId: 'chantier-lyon',
    });

    expect([fromLyon.own, fromLyon.separated]).toEqual([[], []]);
    expect(transferToHint(ACCOUNTS, 'chantier-lyon')).toEqual({
      kind: 'noOtherInCurrency',
      currency: 'EUR',
    });
    for (const fromId of ['compte-courant', 'chantier-dupont']) {
      expect(
        isAccountOffered(
          ACCOUNTS,
          { list: 'transferTo', fromId },
          'chantier-lyon',
        ),
      ).toBe(false);
    }
  });

  it('offers nothing without a « De »', () => {
    const choices = accountChoices(ACCOUNTS, {
      list: 'transferTo',
      fromId: null,
    });

    expect([choices.own, choices.separated]).toEqual([[], []]);
    expect(transferToHint(ACCOUNTS, null)).toBeNull();
  });

  it('keeps the stored choice, archived or on the other side, never another currency or « De »', () => {
    const resided = ACCOUNTS.map((account) =>
      account.id === 'revolut'
        ? { ...account, separatedFromBudget: true }
        : account,
    );
    const offered = (accounts: Account[], fromId: string, selectedId: string) =>
      isAccountOffered(
        accounts,
        { list: 'transferTo', fromId, selectedId },
        selectedId,
      );

    expect(offered(resided, 'compte-courant', 'revolut')).toBe(true);
    expect(offered(ACCOUNTS, 'compte-courant', 'ancien')).toBe(true);
    expect(offered(ACCOUNTS, 'compte-courant', 'chantier-lyon')).toBe(false);
    expect(offered(ACCOUNTS, 'compte-courant', 'compte-courant')).toBe(false);
  });
  it('PUL-396: allowCrossSide offers active own accounts of the same currency on both sides', () => {
    const fromBudget = accountChoices(ACCOUNTS, {
      list: 'transferTo',
      fromId: 'compte-courant',
      allowCrossSide: true,
    });
    expect(ids(fromBudget.own)).toEqual(['revolut']);
    expect(fromBudget.owe).toEqual([]);
    expect(ids(fromBudget.separated)).toEqual([
      'chantier-dupont',
      'chantier-martin',
    ]);
    expect(transferToHint(ACCOUNTS, 'compte-courant', true)).toBeNull();

    const fromSeparated = accountChoices(ACCOUNTS, {
      list: 'transferTo',
      fromId: 'chantier-dupont',
      allowCrossSide: true,
    });
    expect(ids(fromSeparated.own)).toEqual(['compte-courant', 'revolut']);
    expect(fromSeparated.owe).toEqual([]);
    expect(ids(fromSeparated.separated)).toEqual(['chantier-martin']);
    expect(transferToHint(ACCOUNTS, 'chantier-dupont', true)).toBeNull();

    expect(transferToHint(ACCOUNTS, 'chantier-lyon', true)).toEqual({
      kind: 'noOtherInCurrency',
      currency: 'EUR',
    });
  });

  it('PUL-396: allowCrossSide keeps cross-side destination and swaps across sides', () => {
    expect(
      keptTransferTo(ACCOUNTS, {
        fromId: 'chantier-dupont',
        toId: 'compte-courant',
        previousFromId: 'compte-courant',
        allowCrossSide: true,
      }),
    ).toBe('compte-courant');
    expect(
      keptTransferTo(ACCOUNTS, {
        fromId: 'chantier-dupont',
        toId: 'chantier-dupont',
        previousFromId: 'compte-courant',
        allowCrossSide: true,
      }),
    ).toBe('compte-courant');
    expect(
      isCrossSideTransfer(ACCOUNTS, 'compte-courant', 'chantier-dupont'),
    ).toBe(true);
    expect(isCrossSideTransfer(ACCOUNTS, 'compte-courant', 'revolut')).toBe(
      false,
    );
    expect(
      isCrossSideTransfer(ACCOUNTS, 'chantier-dupont', 'chantier-martin'),
    ).toBe(false);
    expect(isCrossSideTransfer(ACCOUNTS, 'compte-courant', null)).toBe(false);
  });
});

describe('keptTransferTo', () => {
  const kept = (
    fromId: string | null,
    toId: string | null,
    previousFromId: string | null = null,
    stored?: { fromId: string | null; toId: string | null },
    accounts: readonly Account[] = ACCOUNTS,
  ) => keptTransferTo(accounts, { fromId, toId, previousFromId, stored });

  it('CA2: the only account offered is prefilled', () => {
    expect(kept('compte-courant', null)).toBe('revolut');
  });

  it('CA4: choosing the « Vers » as « De » swaps the two', () => {
    expect(kept('revolut', 'revolut', 'compte-courant')).toBe('compte-courant');
  });

  it('CA4: the swap picks the previous « De » even when other accounts are offered', () => {
    const livret = account('livret', 'own', false);

    expect(
      kept('revolut', 'revolut', 'compte-courant', undefined, [
        ...ACCOUNTS,
        livret,
      ]),
    ).toBe('compte-courant');
  });

  it('keeps nothing across the sides, and nothing when no account is offered', () => {
    expect(kept('chantier-dupont', 'revolut')).toBe('chantier-martin');
    expect(kept('chantier-lyon', 'revolut')).toBeNull();
  });

  it('CA8: the stored « Vers » counts as a choice only while « De » is the stored one', () => {
    const separated = ACCOUNTS.map((account) =>
      account.id === 'revolut'
        ? { ...account, separatedFromBudget: true }
        : account,
    );
    const stored = { fromId: 'compte-courant', toId: 'revolut' };

    expect(kept('compte-courant', 'revolut', null, stored, separated)).toBe(
      'revolut',
    );
    expect(kept('chantier-dupont', 'revolut', null, stored)).toBe(
      'chantier-martin',
    );
  });
});

describe('accountChoices: creationSource', () => {
  const request = {
    list: 'creationSource',
    currency: 'CHF',
    direction: 'own',
    separatedFromBudget: true,
    value: 3000,
  } as const;

  it('CA13: a separated own account with money lists the active budget accounts of its currency', () => {
    const choices = accountChoices(ACCOUNTS, request);

    expect(ids(choices.own)).toEqual(['compte-courant', 'revolut']);
    expect([choices.owe, choices.separated]).toEqual([[], []]);
  });

  it.each([
    ['no money', { value: 0 }],
    ['a negative value', { value: -50 }],
    ['a debt', { direction: 'owe' }],
    ['an account of the budget', { separatedFromBudget: false }],
    ['another currency', { currency: 'EUR' }],
  ] as const)('CA13: offers nothing for %s', (_, change) => {
    const choices = accountChoices(ACCOUNTS, { ...request, ...change });

    expect([choices.own, choices.owe, choices.separated]).toEqual([[], [], []]);
  });
});

describe('offersBudgetFunding (PUL-388)', () => {
  const offers = (
    fundedFromAssetId: string | null | undefined,
    currency: SupportedCurrency = 'CHF',
    baseCurrency: SupportedCurrency = 'CHF',
  ) => offersBudgetFunding({ fundedFromAssetId, currency, baseCurrency });

  it('asks for a funded account in the budget currency', () => {
    expect(offers('compte-courant')).toBe(true);
  });

  it('never asks without a source account', () => {
    expect(offers(null)).toBe(false);
    expect(offers(undefined)).toBe(false);
  });

  it('never asks for an account in another currency than the budget', () => {
    expect(offers('compte-courant', 'EUR')).toBe(false);
  });
});

describe('nameStartsWithVowel', () => {
  it.each([
    ['Épargne', true],
    ['Écureuil', true],
    ['Île', true],
    ['Œuvre', true],
    ['Revolut', false],
    ['Yuh', false],
    ['', false],
  ])('« %s » → %s', (name, expected) => {
    expect(nameStartsWithVowel(name)).toBe(expected);
  });
});

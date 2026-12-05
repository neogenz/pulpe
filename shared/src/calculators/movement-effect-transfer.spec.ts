import { describe, expect, it } from 'vitest';

import { transferCounts, type TransferMove } from './account-value.js';
import {
  transferEffect,
  type EffectAccount,
  type TransferItem,
} from './movement-effect.js';

// The transfer data set of PUL-393, the same in MovementEffectTransferTests.swift:
// we are on 12 November 2026 at 09:00 UTC, base CHF, 1 EUR = 0.94 CHF.
const NOW = '2026-11-12T09:00:00.000Z';
const MARTIN_ENTRY = '2026-11-12T08:30:00.000Z';
const RATES = { EUR: 0.94 };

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
    separatedFromBudget: false,
    archivedAt: null,
    latestValue: 0,
    latestRecordedAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

const COMPTE_COURANT = account('compte-courant', 'Compte courant', {
  latestValue: 5000,
});
const REVOLUT = account('revolut', 'Revolut', {
  latestValue: 200,
  latestRecordedAt: '2026-11-11T08:00:00.000Z',
});
const CHANTIER_DUPONT = account('chantier-dupont', 'Chantier Dupont', {
  separatedFromBudget: true,
  latestValue: 20000,
});
const CHANTIER_MARTIN = account('chantier-martin', 'Chantier Martin', {
  separatedFromBudget: true,
  latestValue: 3000,
  latestRecordedAt: MARTIN_ENTRY,
});
const CHANTIER_LYON = account('chantier-lyon', 'Chantier Lyon', {
  separatedFromBudget: true,
  currency: 'EUR',
  latestValue: 1000,
  latestRecordedAt: '2026-11-05T08:00:00.000Z',
});
const CHANTIER_ANNECY = account('chantier-annecy', 'Chantier Annecy', {
  separatedFromBudget: true,
  currency: 'EUR',
  latestValue: 500,
  latestRecordedAt: '2026-11-05T08:00:00.000Z',
});
const ANCIEN = account('ancien', 'Ancien', {
  latestValue: 300,
  archivedAt: '2026-11-30T08:00:00.000Z',
});
const ACCOUNTS = [
  COMPTE_COURANT,
  REVOLUT,
  CHANTIER_DUPONT,
  CHANTIER_MARTIN,
  CHANTIER_LYON,
  CHANTIER_ANNECY,
  ANCIEN,
];

function transfer(
  amount: number,
  fromAssetId: string | null,
  toAssetId: string | null,
  overrides: Partial<TransferItem> = {},
): TransferItem {
  return {
    amount,
    fromAssetId,
    toAssetId,
    transferredAt: NOW,
    isCreation: false,
    ...overrides,
  };
}

function effect(
  before: TransferItem | null,
  after: TransferItem | null,
  accounts: readonly EffectAccount[] = ACCOUNTS,
  rates: typeof RATES | Record<string, never> = RATES,
) {
  return transferEffect({
    accounts,
    rates,
    baseCurrency: 'CHF',
    before,
    after,
  });
}

const lines = (result: ReturnType<typeof effect>) =>
  result?.accounts.map(({ name, before, after, includedIn }) => ({
    name,
    before,
    after,
    ...(includedIn === undefined ? {} : { includedIn }),
  }));

const withValues = (values: Record<string, number>) =>
  ACCOUNTS.map((a) => ({ ...a, latestValue: values[a.id] ?? a.latestValue }));

describe('transferCounts', () => {
  const move = (overrides: Partial<TransferMove> = {}): TransferMove => ({
    fromAssetId: 'a',
    toAssetId: 'b',
    amount: 1,
    transferredAt: NOW,
    isCreation: false,
    ...overrides,
  });
  const at = Date.parse(NOW);

  it('counts a transfer strictly after the entry, not at it', () => {
    expect(transferCounts(move(), 'b', at - 1)).toBe(true);
    expect(transferCounts(move(), 'b', at)).toBe(false);
  });

  it('CA11: a creation line also counts at the entry for its « Vers », not its « De »', () => {
    const creation = move({ isCreation: true });

    expect(transferCounts(creation, 'b', at)).toBe(true);
    expect(transferCounts(creation, 'a', at)).toBe(false);
  });
});

describe('transferEffect', () => {
  it('CA2: a transfer moves both accounts and leaves the disponible alone', () => {
    const result = effect(null, transfer(600, 'compte-courant', 'revolut'));

    expect(result?.available).toEqual({ before: 0, after: 0, delta: 0 });
    expect(result?.onceChecked).toBe(false);
    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 5000, after: 4400 },
      { name: 'Revolut', before: 200, after: 800 },
    ]);
  });

  it('CA6: between two separated accounts', () => {
    const result = effect(
      null,
      transfer(2000, 'chantier-dupont', 'chantier-martin'),
    );

    expect(lines(result)).toEqual([
      { name: 'Chantier Dupont', before: 20000, after: 18000 },
      { name: 'Chantier Martin', before: 3000, after: 5000 },
    ]);
  });

  it('CA8: editing the amount moves only the difference', () => {
    const accounts = withValues({ 'compte-courant': 4400, revolut: 800 });
    const result = effect(
      transfer(600, 'compte-courant', 'revolut'),
      transfer(700, 'compte-courant', 'revolut'),
      accounts,
    );

    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 4400, after: 4300 },
      { name: 'Revolut', before: 800, after: 900 },
    ]);
  });

  it('CA9: deleting gives the money back', () => {
    const accounts = withValues({ 'compte-courant': 4300, revolut: 900 });
    const result = effect(
      transfer(700, 'compte-courant', 'revolut'),
      null,
      accounts,
    );

    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 4300, after: 5000 },
      { name: 'Revolut', before: 900, after: 200 },
    ]);
  });

  it('CA10: a transfer dated before the entry of Revolut is already in it', () => {
    const result = effect(
      null,
      transfer(600, 'compte-courant', 'revolut', {
        transferredAt: '2026-11-10T23:00:00.000Z',
      }),
    );

    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 5000, after: 4400 },
      {
        name: 'Revolut',
        before: 200,
        after: 200,
        includedIn: '2026-11-11T08:00:00.000Z',
      },
    ]);
  });

  it('CA10: moving the date to before the entry leaves only the account that already holds it', () => {
    const result = effect(
      transfer(600, 'compte-courant', 'revolut', {
        transferredAt: '2026-11-09T23:00:00.000Z',
      }),
      transfer(600, 'compte-courant', 'revolut', {
        transferredAt: '2026-11-10T23:00:00.000Z',
      }),
    );

    expect(lines(result)).toEqual([
      {
        name: 'Revolut',
        before: 200,
        after: 200,
        includedIn: '2026-11-11T08:00:00.000Z',
      },
    ]);
  });

  it('CA11: a creation line takes the money from its source only, until the account exists', () => {
    const result = effect(
      null,
      transfer(3000, 'compte-courant', null, { isCreation: true }),
    );

    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 5000, after: 2000 },
    ]);
  });

  describe('a creation line of Chantier Martin (CA14, CA15)', () => {
    const creation = (amount: number) =>
      transfer(amount, 'compte-courant', 'chantier-martin', {
        transferredAt: MARTIN_ENTRY,
        isCreation: true,
      });
    const accounts = withValues({ 'compte-courant': 2000 });

    it('CA14: editing its amount moves both accounts', () => {
      expect(lines(effect(creation(3000), creation(3500), accounts))).toEqual([
        { name: 'Compte courant', before: 2000, after: 1500 },
        { name: 'Chantier Martin', before: 3000, after: 3500 },
      ]);
    });

    it('CA14: a later entry of Chantier Martin already holds the change', () => {
      const later = accounts.map((a) =>
        a.id === 'chantier-martin'
          ? { ...a, latestRecordedAt: '2026-11-12T08:45:00.000Z' }
          : a,
      );

      expect(lines(effect(creation(3000), creation(3500), later))).toEqual([
        { name: 'Compte courant', before: 2000, after: 1500 },
        {
          name: 'Chantier Martin',
          before: 3000,
          after: 3000,
          includedIn: '2026-11-12T08:45:00.000Z',
        },
      ]);
    });

    it('CA15: deleting it gives the money back and empties the account', () => {
      expect(lines(effect(creation(3000), null, accounts))).toEqual([
        { name: 'Compte courant', before: 2000, after: 5000 },
        { name: 'Chantier Martin', before: 3000, after: 0 },
      ]);
    });
  });

  it('shows an overdraft as a negative value', () => {
    const result = effect(null, transfer(6000, 'compte-courant', 'revolut'));

    expect(result?.accounts[0]).toMatchObject({ before: 5000, after: -1000 });
  });

  it('announces nothing when nothing changes, or for an amount of 0', () => {
    const same = transfer(600, 'compte-courant', 'revolut');

    expect(effect(same, { ...same })).toBeNull();
    expect(effect(null, transfer(0, 'compte-courant', 'revolut'))).toBeNull();
    expect(effect(null, null)).toBeNull();
  });

  it('never converts: an EUR transfer moves EUR accounts by its amount', () => {
    const result = effect(
      null,
      transfer(100, 'chantier-lyon', 'chantier-annecy'),
    );

    expect(lines(result)).toEqual([
      { name: 'Chantier Lyon', before: 1000, after: 900 },
      { name: 'Chantier Annecy', before: 500, after: 600 },
    ]);
  });

  it('shows no line for an EUR account without a rate', () => {
    const result = effect(
      null,
      transfer(100, 'chantier-lyon', 'chantier-annecy'),
      ACCOUNTS,
      {},
    );

    expect(result?.accounts).toEqual([]);
  });

  it('shows no line for an archived account', () => {
    const result = effect(
      transfer(100, 'compte-courant', 'ancien'),
      transfer(150, 'compte-courant', 'ancien'),
    );

    expect(lines(result)).toEqual([
      { name: 'Compte courant', before: 5000, after: 4950 },
    ]);
  });
});

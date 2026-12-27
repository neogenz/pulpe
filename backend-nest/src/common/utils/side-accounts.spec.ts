import { describe, expect, it, mock } from 'bun:test';
import type { SideAccount } from 'pulpe-shared';
import {
  assertAccountChoice,
  assertAccountsForCreate,
  assertAccountsForUpdate,
  assertCounterpartChoice,
  type CounterpartChoice,
  assertFollowable,
  type FollowableAccount,
  assertFundingAccount,
  assertHoldingAccount,
  assertTransferAccounts,
  readOnce,
  resolveAccountForCreate,
} from './side-accounts';

const account = (
  id: string,
  overrides: Partial<SideAccount> = {},
): SideAccount => ({
  id,
  direction: 'own',
  archivedAt: null,
  separatedFromBudget: false,
  currency: 'CHF',
  ...overrides,
});

const refusedFor = (rule: string) => ({
  code: 'ERR_BUSINESS_RULE_VIOLATION',
  status: 400,
  details: { rule },
});

const accounts = [
  account('courant'),
  account('chantier', { separatedFromBudget: true }),
  account('ancien', { archivedAt: '2026-10-01T00:00:00Z' }),
];

const check = (requested: string | null | undefined, stored: string | null) =>
  assertAccountChoice(async () => accounts, requested, stored, {});

describe('assertAccountChoice', () => {
  it('accepts a budget account and a separated account', async () => {
    await check('courant', null);
    await check('chantier', null);
  });

  it('refuses an archived account being set', async () => {
    await expect(check('ancien', null)).rejects.toMatchObject(
      refusedFor('this account cannot be chosen'),
    );
  });

  it('keeps an archived account that is already stored', async () => {
    await check('ancien', 'ancien');
  });

  it('refuses an archived account when another one was stored', async () => {
    await expect(check('ancien', 'courant')).rejects.toMatchObject(
      refusedFor('this account cannot be chosen'),
    );
  });

  it('accepts null and undefined without reading any account', async () => {
    const load = mock(async () => accounts);
    await assertAccountChoice(load, null, 'ancien', {});
    await assertAccountChoice(load, undefined, 'ancien', {});
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses an account the caller does not own', async () => {
    await expect(check('inconnu', null)).rejects.toMatchObject(
      refusedFor('this account cannot be chosen'),
    );
  });
});

describe('assertCounterpartChoice (PUL-392)', () => {
  const sides = [
    account('courant'),
    account('livret'),
    account('chantier', { separatedFromBudget: true }),
    account('commun', { separatedFromBudget: true }),
    account('credit', { direction: 'owe' }),
    account('pret', { direction: 'owe', separatedFromBudget: true }),
    account('ancien', {
      separatedFromBudget: true,
      archivedAt: '2026-10-01T00:00:00Z',
    }),
    account('archive', { archivedAt: '2026-10-01T00:00:00Z' }),
  ];
  const choice = (
    kind: CounterpartChoice['kind'],
    accountId: string | null,
    assetId: string | null,
  ): CounterpartChoice => ({ kind, accountId, assetId });
  const check = (after: CounterpartChoice, stored: CounterpartChoice | null) =>
    assertCounterpartChoice(async () => sides, after, stored, {});
  const refusal = (promise: Promise<void>) =>
    expect(promise).rejects.toMatchObject(
      refusedFor('this counterpart cannot be chosen'),
    );

  it('accepts what the list offers', async () => {
    await check(choice('expense', 'courant', 'commun'), null);
    await check(choice('saving', 'courant', 'livret'), null);
    await check(choice('income', null, 'chantier'), null);
    await check(choice('expense', 'chantier', 'credit'), null);
    await check(choice('expense', 'courant', 'pret'), null);
  });

  it('refuses an Épargne with a counterpart on a separated « Compte »', async () => {
    await refusal(check(choice('saving', 'chantier', 'commun'), null));
  });

  it('refuses a Dépense « Versée sur » an account of the budget', async () => {
    await refusal(check(choice('expense', 'courant', 'livret'), null));
  });

  it('refuses a Revenu drawn from a separated account on a separated « Compte »', async () => {
    await refusal(check(choice('income', 'commun', 'chantier'), null));
  });

  it('refuses a debt on a « Compte » that is separated, for an Épargne', async () => {
    await refusal(check(choice('saving', 'courant', 'credit'), null));
  });

  it('reads no account without a counterpart or with an unchanged triple', async () => {
    const load = mock(async () => sides);
    await assertCounterpartChoice(
      load,
      choice('expense', 'courant', null),
      null,
      {},
    );
    await assertCounterpartChoice(
      load,
      choice('expense', 'courant', 'livret'),
      choice('expense', 'courant', 'livret'),
      {},
    );
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps a stored choice the list no longer offers', async () => {
    const stored = choice('saving', 'chantier', 'commun');
    await check({ ...stored }, stored);
  });

  it('keeps a Revenu origin archived since it was saved when the « Compte » moves to another budget account', async () => {
    await check(
      choice('income', 'livret', 'archive'),
      choice('income', 'courant', 'archive'),
    );
  });

  it('refuses a Revenu with a kept archived origin when the « Compte » moves to a separated account', async () => {
    await refusal(
      check(
        choice('income', 'chantier', 'archive'),
        choice('income', 'courant', 'archive'),
      ),
    );
  });

  it('still refuses a Revenu whose origin changed to one the list does not offer', async () => {
    await refusal(
      check(
        choice('income', 'courant', 'ancien'),
        choice('income', 'courant', 'livret'),
      ),
    );
  });

  it('checks again when the nature or the « Compte » changes', async () => {
    const stored = choice('saving', 'courant', 'livret');
    await refusal(check(choice('expense', 'courant', 'livret'), stored));
    await refusal(check(choice('saving', 'chantier', 'livret'), stored));
  });

  it('accepts a counterpart kept on a nature change the list still offers', async () => {
    await check(
      choice('saving', 'courant', 'commun'),
      choice('expense', 'courant', 'commun'),
    );
  });
});

describe('the accounts of a line', () => {
  it('reads the accounts once for a line that names an account and a counterpart', async () => {
    const load = mock(async () => accounts);

    const accountId = await resolveAccountForCreate(
      readOnce(load),
      { kind: 'expense', accountId: 'courant', assetId: 'chantier' },
      {},
      async () => null,
    );

    expect(accountId).toBe('courant');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('checks the account sent before reading the default, then the counterpart against the default', async () => {
    const readDefault = mock(async () => 'chantier');
    const load = async () => accounts;

    await expect(
      resolveAccountForCreate(
        load,
        { kind: 'saving', accountId: 'ancien', assetId: 'courant' },
        {},
        readDefault,
      ),
    ).rejects.toMatchObject(refusedFor('this account cannot be chosen'));
    expect(readDefault).not.toHaveBeenCalled();
    await expect(
      resolveAccountForCreate(
        load,
        { kind: 'saving', assetId: 'courant' },
        {},
        readDefault,
      ),
    ).rejects.toMatchObject(refusedFor('this counterpart cannot be chosen'));
  });

  it('checks the counterpart of a template line without any default account', async () => {
    const create = (line: Parameters<typeof assertAccountsForCreate>[1]) =>
      assertAccountsForCreate(async () => accounts, line, {});

    await create({ kind: 'income' });
    await create({ kind: 'saving', assetId: 'courant' });
    await expect(
      create({ kind: 'expense', accountId: 'ancien' }),
    ).rejects.toMatchObject(refusedFor('this account cannot be chosen'));
    await expect(
      create({ kind: 'expense', assetId: 'courant' }),
    ).rejects.toMatchObject(refusedFor('this counterpart cannot be chosen'));
  });

  it('checks a patched account against the counterpart the line keeps', async () => {
    const stored: CounterpartChoice = {
      kind: 'expense',
      accountId: 'courant',
      assetId: 'chantier',
    };
    const load = mock(async () => accounts);

    await assertAccountsForUpdate(load, { kind: 'expense' }, stored, {});
    expect(load).not.toHaveBeenCalled();
    await expect(
      assertAccountsForUpdate(load, { accountId: 'chantier' }, stored, {}),
    ).rejects.toMatchObject(refusedFor('this counterpart cannot be chosen'));
  });
});

describe('assertFollowable (PUL-391 CA1)', () => {
  const comptePro: FollowableAccount = {
    direction: 'own',
    archivedAt: null,
    separatedFromBudget: false,
    currency: 'CHF',
    inPulpe: true,
  };
  const chantier: FollowableAccount = {
    ...comptePro,
    separatedFromBudget: true,
    inPulpe: false,
  };
  const follow =
    (
      stored: FollowableAccount,
      patch: Parameters<typeof assertFollowable>[1],
    ) =>
    () =>
      assertFollowable(stored, patch, {});

  it('refuses to follow a separated account', () => {
    expect(follow(chantier, { inPulpe: true })).toThrow(
      expect.objectContaining(
        refusedFor('a separated account cannot be followed'),
      ),
    );
  });

  it('follows a budget account, in any currency', () => {
    expect(
      follow(
        { ...comptePro, inPulpe: false, currency: 'EUR' },
        { inPulpe: true },
      ),
    ).not.toThrow();
    expect(
      follow(
        { ...comptePro, inPulpe: false, direction: 'owe' },
        { inPulpe: true },
      ),
    ).not.toThrow();
  });

  it('follows a separated account put back in the budget by the same patch', () => {
    expect(
      follow(chantier, { separatedFromBudget: false, inPulpe: true }),
    ).not.toThrow();
  });

  it('refuses to keep following an account the same patch separates or archives', () => {
    expect(
      follow(comptePro, { separatedFromBudget: true, inPulpe: true }),
    ).toThrow(
      expect.objectContaining(
        refusedFor('a separated account cannot be followed'),
      ),
    );
    expect(follow(comptePro, { archived: true, inPulpe: true })).toThrow(
      expect.objectContaining(
        refusedFor('a separated account cannot be followed'),
      ),
    );
  });

  it('never checks a patch that does not follow, nor the stored following', () => {
    expect(follow(chantier, {})).not.toThrow();
    expect(follow(chantier, { inPulpe: false })).not.toThrow();
    expect(follow(comptePro, { separatedFromBudget: true })).not.toThrow();
    expect(
      follow({ ...chantier, inPulpe: true }, { inPulpe: true }),
    ).not.toThrow();
  });
});

describe('transfer and funding choices (PUL-393)', () => {
  const accounts = [
    account('courant'),
    account('revolut'),
    account('dupont', { separatedFromBudget: true }),
    account('martin', { separatedFromBudget: true }),
    account('lyon', { separatedFromBudget: true, currency: 'EUR' }),
    account('credit', { direction: 'owe' }),
    account('ancien', { archivedAt: '2026-10-01T00:00:00Z' }),
  ];
  const load = async () => accounts;

  describe('assertTransferAccounts', () => {
    const create = (from: string, to: string) =>
      assertTransferAccounts(load, { from, to, stored: null }, {});
    const stored = { from: 'courant', to: 'revolut' };

    it('accepts two own accounts of the same side and currency', async () => {
      await create('courant', 'revolut');
      await create('dupont', 'martin');
    });

    it.each([
      ['a separated account from a budget one (CA4)', 'courant', 'dupont'],
      ['another currency (CA7)', 'courant', 'lyon'],
      ['a debt as « Vers »', 'courant', 'credit'],
      ['a debt as « De »', 'credit', 'courant'],
      ['an archived « De »', 'ancien', 'revolut'],
      ['an archived « Vers »', 'courant', 'ancien'],
      ['the same account twice', 'courant', 'courant'],
      ['an account the caller does not own', 'courant', 'inconnu'],
    ])('refuses %s', async (_, from, to) => {
      await expect(create(from, to)).rejects.toMatchObject(
        refusedFor('this transfer account cannot be chosen'),
      );
    });

    it('reads no account when neither account changes', async () => {
      const reads = mock(load);
      await assertTransferAccounts(
        reads,
        { from: 'courant', to: 'revolut', stored },
        {},
      );
      expect(reads).not.toHaveBeenCalled();
    });

    it('keeps an unchanged « De » archived or moved to the other side', async () => {
      await assertTransferAccounts(
        load,
        { from: 'ancien', to: 'courant', stored: { from: 'ancien', to: 'x' } },
        {},
      );
      await assertTransferAccounts(
        async () =>
          accounts.map((a) =>
            a.id === 'courant' ? { ...a, separatedFromBudget: true } : a,
          ),
        { from: 'courant', to: 'dupont', stored },
        {},
      );
    });

    it('refuses a changed « Vers » the list does not offer, with « De » unchanged (CA4)', async () => {
      await expect(
        assertTransferAccounts(
          load,
          { from: 'courant', to: 'dupont', stored },
          {},
        ),
      ).rejects.toMatchObject(
        refusedFor('this transfer account cannot be chosen'),
      );
    });

    it('checks the whole pair when « De » changes: the stored « Vers » would cross the sides', async () => {
      await expect(
        assertTransferAccounts(
          load,
          { from: 'dupont', to: 'revolut', stored },
          {},
        ),
      ).rejects.toMatchObject(
        refusedFor('this transfer account cannot be chosen'),
      );
    });

    it('checks the whole pair when « De » changes on a transfer whose « Vers » was re-sided', async () => {
      const resided = accounts.map((a) =>
        a.id === 'revolut' ? { ...a, separatedFromBudget: true } : a,
      );
      const pair = (from: string) =>
        assertTransferAccounts(
          async () => resided,
          { from, to: 'revolut', stored },
          {},
        );
      await expect(pair('ancien')).rejects.toMatchObject(
        refusedFor('this transfer account cannot be chosen'),
      );
      await pair('dupont');
    });

    it('refuses a changed account on a transfer whose other account was deleted', async () => {
      await expect(
        assertTransferAccounts(
          load,
          { from: 'revolut', to: null, stored: { from: 'courant', to: null } },
          {},
        ),
      ).rejects.toMatchObject(
        refusedFor('this transfer account cannot be chosen'),
      );
    });
  });

  describe('assertFundingAccount (CA11, CA13)', () => {
    const chantierMartin: Parameters<typeof assertFundingAccount>[1] = {
      currency: 'CHF',
      direction: 'own',
      separatedFromBudget: true,
      value: 3000,
    };
    const fund = (
      fundedFromAssetId: string | undefined,
      overrides: Partial<typeof chantierMartin> = {},
    ) =>
      assertFundingAccount(
        load,
        { ...chantierMartin, ...overrides, fundedFromAssetId },
        {},
      );

    it('accepts an own budget account in the currency of the new separated account', async () => {
      await fund('courant');
      await fund('revolut');
    });

    it('reads no account without funding', async () => {
      const reads = mock(load);
      await assertFundingAccount(
        reads,
        { ...chantierMartin, fundedFromAssetId: undefined },
        {},
      );
      expect(reads).not.toHaveBeenCalled();
    });

    it.each([
      ['a debt', { direction: 'owe' as const }, 'courant'],
      ['a value of 0', { value: 0 }, 'courant'],
      [
        'an account kept in the budget',
        { separatedFromBudget: false },
        'courant',
      ],
      ['another currency', { currency: 'EUR' as const }, 'courant'],
      ['from a separated account', {}, 'dupont'],
      ['from an archived account', {}, 'ancien'],
    ])('refuses funding %s', async (_, overrides, from) => {
      await expect(fund(from, overrides)).rejects.toMatchObject(
        refusedFor('this funding account cannot be chosen'),
      );
    });
  });
});

describe('assertHoldingAccount (PUL-391, PUL-393)', () => {
  const accounts = [
    account('pro'),
    account('revolut'),
    account('livret', { currency: 'EUR' }),
    account('carte', { direction: 'owe' }),
    account('ancien', { archivedAt: '2026-10-01T00:00:00Z' }),
    account('chantier', { separatedFromBudget: true }),
    account('commun', { separatedFromBudget: true }),
  ];
  const chantier: Parameters<typeof assertHoldingAccount>[1] = {
    holdingAccountId: undefined,
    accountId: 'chantier',
    currency: 'CHF',
    direction: 'own',
    separatedFromBudget: true,
    selectedId: null,
  };
  const hold = (
    holdingAccountId: string | null | undefined,
    overrides: Partial<typeof chantier> = {},
  ) =>
    assertHoldingAccount(
      async () => accounts,
      { ...chantier, ...overrides, holdingAccountId },
      {},
    );

  it('accepts an own budget account in the currency of the separated account', async () => {
    await hold('pro');
    await hold('revolut');
  });

  it('accepts it at creation, without an account id', async () => {
    await hold('pro', { accountId: undefined, selectedId: undefined });
  });

  it('accepts null, undefined and the stored value without reading any account', async () => {
    const reads = mock(async () => accounts);
    for (const holdingAccountId of [null, undefined, 'ancien']) {
      await assertHoldingAccount(
        reads,
        { ...chantier, selectedId: 'ancien', holdingAccountId },
        {},
      );
    }
    expect(reads).not.toHaveBeenCalled();
  });

  it.each([
    ['a separated account', 'commun', {}],
    ['a debt', 'carte', {}],
    ['another currency', 'livret', {}],
    ['an archived account not stored', 'ancien', {}],
    ['the account itself', 'chantier', {}],
    ['an account the caller does not own', 'inconnu', {}],
    ['on an account of the budget', 'pro', { separatedFromBudget: false }],
    ['on a separated debt', 'pro', { direction: 'owe' as const }],
  ])('refuses %s', async (_, holder, overrides) => {
    await expect(hold(holder, overrides)).rejects.toMatchObject(
      refusedFor('this holding account cannot be chosen'),
    );
  });
});

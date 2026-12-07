import { describe, expect, it } from 'vitest';
import type { Asset, AssetCategory } from 'pulpe-shared';
import {
  CHANTIER_PORTE,
  CHANTIER_LYON_TRANSFER,
  COMPTE_COURANT,
  COMPTE_PRO,
  TRANSFER_ASSETS,
} from '@app/testing/net-worth-fixtures';
import {
  buildAssetCreate,
  buildAssetEdit,
  defaultCategoryKey,
  holdingAccountRequest,
  needsBudgetFundingAnswer,
  NEW_CATEGORY_PREFIX,
  OTHER_TYPE_KEY,
  typeOptionsFor,
  type AssetFormValue,
} from './asset-form-dialog.schema';

const CHECKING = '11111111-1111-4111-8111-111111111111';
const LOANS = '33333333-3333-4333-8333-333333333333';

const value: AssetFormValue = {
  name: 'UBS',
  direction: 'own',
  categoryKey: CHECKING,
  typeName: '',
  currency: 'CHF',
  value: 1200,
  isOverdraft: false,
  countedInBudget: true,
  fundedFromAssetId: null,
  holdingAccountId: null,
  fundedFromBudget: null,
};

const asset: Asset = {
  id: '22222222-2222-4222-8222-222222222222',
  categoryId: CHECKING,
  name: 'UBS',
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: false,
  archivedAt: null,
  recordedValue: 1200,
  latestValue: 1200,
  latestRecordedAt: '2026-11-03T10:00:00.000Z',
  convertedValue: 1200,
  suggestion: null,
};

const categories: AssetCategory[] = [
  { id: CHECKING, name: 'Comptes', total: 1200 },
  { id: LOANS, name: 'Crédit', total: 0 },
];

describe('asset form schema', () => {
  it('builds a create request around an existing Type', () => {
    expect(buildAssetCreate(value)).toEqual({
      asset: {
        name: 'UBS',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: false,
        value: 1200,
      },
      category: { id: CHECKING },
    });
  });

  it('CA1: a new account set apart is created separated from the budget', () => {
    expect(
      buildAssetCreate({ ...value, countedInBudget: false }).asset
        .separatedFromBudget,
    ).toBe(true);
  });

  it('CA1: switching the setting is a patch of its own', () => {
    expect(buildAssetEdit({ ...value, countedInBudget: false }, asset)).toEqual(
      {
        updates: { separatedFromBudget: true },
      },
    );
    expect(
      buildAssetEdit(
        { ...value, countedInBudget: true },
        { ...asset, separatedFromBudget: true },
      ),
    ).toEqual({ updates: { separatedFromBudget: false } });
  });

  it('turns a suggestion or a typed name into a Type to resolve by name', () => {
    expect(
      buildAssetCreate({
        ...value,
        categoryKey: `${NEW_CATEGORY_PREFIX}Placements`,
      }).category,
    ).toEqual({ name: 'Placements' });
    expect(
      buildAssetCreate({
        ...value,
        categoryKey: OTHER_TYPE_KEY,
        typeName: 'Crypto',
      }).category,
    ).toEqual({ name: 'Crypto' });
  });

  it('signs the first value of an overdrawn account, never the one of a debt', () => {
    expect(buildAssetCreate({ ...value, isOverdraft: true }).asset.value).toBe(
      -1200,
    );
    expect(
      buildAssetCreate({ ...value, direction: 'owe', isOverdraft: true }).asset
        .value,
    ).toBe(1200);
  });

  it('trims the name and refuses a blank one', () => {
    expect(buildAssetCreate({ ...value, name: '  UBS  ' }).asset.name).toBe(
      'UBS',
    );
    expect(() => buildAssetCreate({ ...value, name: '   ' })).toThrow();
  });

  it('keeps only the changed parts of an edit', () => {
    expect(buildAssetEdit(value, asset)).toEqual({});
    expect(buildAssetEdit({ ...value, value: 1500 }, asset)).toEqual({
      value: 1500,
    });
    expect(buildAssetEdit({ ...value, name: 'UBS Pro' }, asset)).toEqual({
      updates: { name: 'UBS Pro' },
    });
    expect(
      buildAssetEdit(
        { ...value, categoryKey: `${NEW_CATEGORY_PREFIX}Cash` },
        asset,
      ),
    ).toEqual({ category: { name: 'Cash' } });
    expect(buildAssetEdit({ ...value, isOverdraft: true }, asset)).toEqual({
      value: -1200,
    });
  });

  describe('Type options', () => {
    const debt: Asset = {
      ...asset,
      id: '44444444-4444-4444-8444-444444444444',
      categoryId: LOANS,
      direction: 'owe',
    };

    it('lists the Types a direction uses, then its unused suggestions', () => {
      const own = typeOptionsFor(
        'own',
        categories,
        [asset, debt],
        ['Comptes', 'Épargne'],
      );

      expect(own.used.map((category) => category.name)).toEqual(['Comptes']);
      expect(own.suggestions).toEqual(['Épargne']);
    });

    it('never offers a debt the Types of what I own', () => {
      const owe = typeOptionsFor(
        'owe',
        categories,
        [asset],
        ['Crédit', 'Hypothèque'],
      );

      expect(owe.used).toEqual([]);
      expect(owe.suggestions).toEqual(['Crédit', 'Hypothèque']);
      expect(defaultCategoryKey(owe)).toBe(`${NEW_CATEGORY_PREFIX}Crédit`);
    });

    it('defaults to the most used Type of the direction', () => {
      const options = typeOptionsFor(
        'own',
        [...categories, { id: 'savings', name: 'Épargne', total: 0 }],
        [
          asset,
          { ...asset, id: 'b', categoryId: 'savings' },
          { ...asset, id: 'c', categoryId: 'savings' },
        ],
        ['Comptes'],
      );

      expect(defaultCategoryKey(options)).toBe('savings');
    });
  });

  it('records a snapshot only when the typed value differs from the up-to-date one', () => {
    const livret = { ...asset, recordedValue: 10_000, latestValue: 10_500 };

    expect(buildAssetEdit({ ...value, value: 10_500 }, livret)).toEqual({});
    expect(buildAssetEdit({ ...value, value: 10_000 }, livret)).toEqual({
      value: 10_000,
    });
  });

  describe('funded creation (PUL-393)', () => {
    const separated: AssetFormValue = {
      ...value,
      name: 'Chantier Martin',
      value: 3000,
      countedInBudget: false,
      fundedFromAssetId: COMPTE_COURANT.id,
    };

    it('CA11: sends the account the money comes from while the list still offers it', () => {
      expect(
        buildAssetCreate(separated, TRANSFER_ASSETS).asset.fundedFromAssetId,
      ).toBe(COMPTE_COURANT.id);
    });

    it('CA12: sends nothing for « Non »', () => {
      expect(
        buildAssetCreate(
          { ...separated, fundedFromAssetId: null },
          TRANSFER_ASSETS,
        ).asset,
      ).not.toHaveProperty('fundedFromAssetId');
    });

    it.each([
      ['a value passed to 0', { value: 0 }],
      ['a debt', { direction: 'owe' as const }],
      ['an account put back in the budget', { countedInBudget: true }],
      ['another currency', { currency: 'EUR' as const }],
    ])('CA13: drops a stale choice after %s', (_label, change) => {
      expect(
        buildAssetCreate({ ...separated, ...change }, TRANSFER_ASSETS).asset,
      ).not.toHaveProperty('fundedFromAssetId');
    });

    it('CA13: drops a source that is not a budget account of that currency', () => {
      expect(
        buildAssetCreate(
          { ...separated, fundedFromAssetId: CHANTIER_LYON_TRANSFER.id },
          TRANSFER_ASSETS,
        ).asset,
      ).not.toHaveProperty('fundedFromAssetId');
    });
  });

  describe('« Son argent est sur » (PUL-391)', () => {
    const chantier = CHANTIER_PORTE;
    const form = (changes: Partial<AssetFormValue>): AssetFormValue => ({
      ...value,
      name: chantier.name,
      categoryKey: chantier.categoryId,
      value: 20_000,
      countedInBudget: false,
      holdingAccountId: COMPTE_PRO.id,
      ...changes,
    });

    it('asks for the budget accounts, never the account itself, and keeps the stored one', () => {
      expect(holdingAccountRequest(form({}), chantier)).toEqual({
        list: 'holdingAccount',
        accountId: chantier.id,
        currency: 'CHF',
        selectedId: COMPTE_PRO.id,
      });
    });

    it('sends the link alone when it changed', () => {
      const original = { ...chantier, holdingAccountId: null };

      expect(buildAssetEdit(form({}), original).updates).toEqual({
        holdingAccountId: COMPTE_PRO.id,
      });
    });

    it('sends null when « Aucun » replaces a link, and nothing when it is unchanged', () => {
      expect(
        buildAssetEdit(form({ holdingAccountId: null }), chantier).updates,
      ).toEqual({ holdingAccountId: null });
      expect(buildAssetEdit(form({}), chantier)).toEqual({});
    });

    it('treats an absent link as « Aucun »', () => {
      const unlinked = { ...chantier, holdingAccountId: undefined };

      expect(
        buildAssetEdit(form({ holdingAccountId: null }), unlinked),
      ).toEqual({});
    });

    it('sends no link once the account is counted in the budget again', () => {
      const edit = buildAssetEdit(
        form({ countedInBudget: true, holdingAccountId: null }),
        chantier,
      );

      expect(edit.updates).toEqual({ separatedFromBudget: false });
    });
  });

  describe('« Modifier » an account that carries separated money (PUL-391)', () => {
    const held = [CHANTIER_PORTE];
    // The form shows the bank balance: 25 000 = 5 000 + 20 000.
    const typed = (bank: number, changes: Partial<AssetFormValue> = {}) => ({
      ...value,
      name: COMPTE_PRO.name,
      categoryKey: COMPTE_PRO.categoryId,
      value: Math.abs(bank),
      isOverdraft: bank < 0,
      ...changes,
    });

    it('records what stays for the budget: 26 000 at the bank is 6 000', () => {
      expect(buildAssetEdit(typed(26_000), COMPTE_PRO, held).value).toBe(6_000);
    });

    it('records a negative remainder: 15 000 at the bank is -5 000', () => {
      expect(buildAssetEdit(typed(15_000), COMPTE_PRO, held).value).toBe(
        -5_000,
      );
    });

    it('records nothing when the bank balance was not touched', () => {
      expect(buildAssetEdit(typed(25_000), COMPTE_PRO, held)).toEqual({});
    });

    it('records the typed value whole once the account leaves the budget', () => {
      const edit = buildAssetEdit(
        typed(26_000, { countedInBudget: false }),
        COMPTE_PRO,
        held,
      );

      expect(edit.value).toBe(26_000);
    });

    it('stays as today without a held account', () => {
      expect(buildAssetEdit(typed(5_500), COMPTE_PRO).value).toBe(5_500);
    });
  });

  describe('creation with « Son argent est sur » and the question (PUL-393)', () => {
    const separated: AssetFormValue = {
      ...value,
      name: 'Chantier Martin',
      value: 3000,
      countedInBudget: false,
      fundedFromAssetId: COMPTE_COURANT.id,
      holdingAccountId: COMPTE_COURANT.id,
    };
    const create = (
      change: Partial<AssetFormValue> = {},
      base = 'CHF' as const,
    ) =>
      buildAssetCreate({ ...separated, ...change }, TRANSFER_ASSETS, base)
        .asset;

    it('asks for the budget accounts, with no account of its own at creation', () => {
      expect(holdingAccountRequest(separated, null)).toEqual({
        list: 'holdingAccount',
        currency: 'CHF',
      });
    });

    it('sends the account the money is on', () => {
      expect(create().holdingAccountId).toBe(COMPTE_COURANT.id);
      expect(create({ fundedFromAssetId: null }).holdingAccountId).toBe(
        COMPTE_COURANT.id,
      );
    });

    it.each([
      ['no account chosen', { holdingAccountId: null }],
      ['an account counted in the budget', { countedInBudget: true }],
      ['a debt', { direction: 'owe' as const }],
      ['a separated account', { holdingAccountId: CHANTIER_LYON_TRANSFER.id }],
    ])('sends no holding account for %s', (_label, change) => {
      expect(create(change)).not.toHaveProperty('holdingAccountId');
    });

    it('sends the answer, « Oui » or « Non »', () => {
      expect(create({ fundedFromBudget: true }).fundedFromBudget).toBe(true);
      expect(create({ fundedFromBudget: false }).fundedFromBudget).toBe(false);
    });

    it.each([
      ['no answer yet', { fundedFromBudget: null }],
      ['no source', { fundedFromAssetId: null, fundedFromBudget: true }],
      ['a source gone stale', { value: 0, fundedFromBudget: true }],
    ])('sends no answer with %s', (_label, change) => {
      expect(create(change)).not.toHaveProperty('fundedFromBudget');
    });

    it('sends no answer outside the budget currency', () => {
      expect(
        buildAssetCreate(
          { ...separated, currency: 'EUR', fundedFromBudget: true },
          TRANSFER_ASSETS,
          'CHF',
        ).asset,
      ).not.toHaveProperty('fundedFromBudget');
    });

    it('waits for an answer only while the question is shown', () => {
      const wait = (change: Partial<AssetFormValue>) =>
        needsBudgetFundingAnswer(
          { ...separated, ...change },
          TRANSFER_ASSETS,
          'CHF',
        );

      expect(wait({})).toBe(true);
      expect(wait({ fundedFromBudget: false })).toBe(false);
      expect(wait({ fundedFromAssetId: null })).toBe(false);
      expect(wait({ currency: 'EUR' })).toBe(false);
    });
  });
});

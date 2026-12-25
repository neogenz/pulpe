import { describe, expect, it } from 'vitest';
import { type Asset, emptyAssetDraft } from 'pulpe-shared';
import {
  type AssetFormModel,
  buildAssetCreate,
  buildAssetEdit,
  categoryKeyOf,
  draftOf,
  NEW_CATEGORY_PREFIX,
  OTHER_TYPE_KEY,
} from './asset-form-dialog.schema';

const CHECKING = '11111111-1111-4111-8111-111111111111';

const model: AssetFormModel = {
  ...emptyAssetDraft('CHF'),
  name: 'UBS',
  categoryKey: CHECKING,
  typeName: '',
  amount: 1200,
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

const create = (change: Partial<AssetFormModel> = {}) =>
  buildAssetCreate({ ...model, ...change }, [], 'CHF');
const edit = (change: Partial<AssetFormModel> = {}) =>
  buildAssetEdit({ ...model, ...change }, asset, []);

describe('asset form schema', () => {
  it('builds a create request around an existing Type', () => {
    expect(create()).toEqual({
      asset: {
        name: 'UBS',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: false,
        value: 1200,
      },
      category: { kind: 'existing', id: CHECKING },
    });
  });

  it('turns a suggestion or a typed name into a Type to resolve by name', () => {
    expect(
      create({ categoryKey: `${NEW_CATEGORY_PREFIX}Placements` })?.category,
    ).toEqual({ kind: 'starter', name: 'Placements' });
    expect(
      create({ categoryKey: OTHER_TYPE_KEY, typeName: 'Crypto' })?.category,
    ).toEqual({ kind: 'starter', name: 'Crypto' });
  });

  it('has no Type while « Autre type… » has no name', () => {
    const other = { ...model, categoryKey: OTHER_TYPE_KEY, typeName: '  ' };

    expect(draftOf(other).category).toBeNull();
    expect(create(other)).toBeNull();
  });

  it('gives each choice the key the select reads back', () => {
    for (const categoryKey of [CHECKING, `${NEW_CATEGORY_PREFIX}Cash`]) {
      expect(categoryKeyOf(draftOf({ ...model, categoryKey }).category)).toBe(
        categoryKey,
      );
    }
  });

  it('refuses a blank name', () => {
    expect(() => create({ name: '   ' })).toThrow();
  });

  it('keeps only the changed parts of an edit, the value apart from the patch', () => {
    expect(edit()).toEqual({});
    expect(edit({ amount: 1500 })).toEqual({ value: 1500 });
    expect(edit({ name: 'UBS Pro', countsInBudget: false })).toEqual({
      updates: { name: 'UBS Pro', separatedFromBudget: true },
    });
    expect(edit({ categoryKey: `${NEW_CATEGORY_PREFIX}Cash` })).toEqual({
      category: { kind: 'starter', name: 'Cash' },
    });
  });
});

import { describe, it, expect } from 'vitest';
import {
  assetBudgetImpactQuerySchema,
  assetBudgetImpactResponseSchema,
  assetCategoryCreateSchema,
  assetCreateSchema,
  assetSchema,
  assetSnapshotsCreateSchema,
  assetUpdateSchema,
  netWorthResponseSchema,
  budgetLineSchema,
  templateLineSchema,
  assetRecordSchema,
  budgetDetailsResponseSchema,
  budgetWithDetailsSchema,
  templateLinesResponseSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const CATEGORY_ID = '550e8400-e29b-41d4-a716-446655440001';
const ASSET_ID = '550e8400-e29b-41d4-a716-446655440002';
const OTHER_ASSET_ID = '550e8400-e29b-41d4-a716-446655440003';

const validCreate = {
  name: 'Compte UBS',
  categoryId: CATEGORY_ID,
  currency: 'CHF',
  direction: 'own',
  value: 1000,
};

describe('assetCreateSchema', () => {
  it('should reject an unknown key (strict contract)', () => {
    expect(
      refusals(assetCreateSchema, {
        ...validCreate,
        color: 'red',
      }),
    ).toEqual(['unrecognized_keys color']);
  });

  it('should default inPulpe to false', () => {
    const result = assetCreateSchema.safeParse(validCreate);

    expect(result.data?.inPulpe).toBe(false);
  });

  it('should accept a negative value (overdraft; the sign rule lives in the backend)', () => {
    const result = assetCreateSchema.safeParse({ ...validCreate, value: -200 });

    expect(result.success).toBe(true);
  });

  it('should reject a currency outside CHF and EUR', () => {
    expect(
      refusals(assetCreateSchema, {
        ...validCreate,
        currency: 'USD',
      }),
    ).toEqual(['currency invalid_value']);
  });

  it('should reject a whitespace-only name and one past 100 characters', () => {
    expect(
      refusals(assetCreateSchema, { ...validCreate, name: '   ' }),
    ).toEqual(['name too_small']);
    expect(
      refusals(assetCreateSchema, { ...validCreate, name: 'a'.repeat(101) }),
    ).toEqual(['name too_big']);
  });

  it('should require the first value', () => {
    const { value: _value, ...withoutValue } = validCreate;

    expect(refusals(assetCreateSchema, withoutValue)).toEqual([
      'value invalid_type',
    ]);
  });
});

describe('assetUpdateSchema', () => {
  it('should refuse to change the currency or the direction after creation', () => {
    expect(refusals(assetUpdateSchema, { currency: 'EUR' })).toEqual([
      'unrecognized_keys currency',
      'custom Au moins un champ à modifier est requis.',
    ]);
    expect(refusals(assetUpdateSchema, { direction: 'owe' })).toEqual([
      'unrecognized_keys direction',
      'custom Au moins un champ à modifier est requis.',
    ]);
  });

  it('should accept a partial patch', () => {
    expect(assetUpdateSchema.safeParse({ archived: true }).success).toBe(true);
  });

  it('should reject an empty patch', () => {
    expect(refusals(assetUpdateSchema, {})).toEqual([
      'custom Au moins un champ à modifier est requis.',
    ]);
  });
});

describe('assetSnapshotsCreateSchema', () => {
  it('should reject an empty batch', () => {
    expect(refusals(assetSnapshotsCreateSchema, { items: [] })).toEqual([
      'items too_small',
    ]);
  });

  it('should reject the same asset twice in one batch', () => {
    expect(
      refusals(assetSnapshotsCreateSchema, {
        items: [
          { assetId: ASSET_ID, value: 1 },
          { assetId: ASSET_ID, value: 2 },
        ],
      }),
    ).toEqual([
      'items custom Un avoir ne peut apparaître qu’une fois dans le lot.',
    ]);
  });

  it('should accept two distinct assets', () => {
    const result = assetSnapshotsCreateSchema.safeParse({
      items: [
        { assetId: ASSET_ID, value: 1 },
        { assetId: OTHER_ASSET_ID, value: 2 },
      ],
    });

    expect(result.success).toBe(true);
  });
});

describe('assetCategoryCreateSchema', () => {
  it('should reject a name past 30 characters after trim', () => {
    expect(
      refusals(assetCategoryCreateSchema, { name: 'a'.repeat(31) }),
    ).toEqual(['name too_big']);
  });

  it('should trim before validating length', () => {
    const result = assetCategoryCreateSchema.safeParse({
      name: `  ${'a'.repeat(30)}  `,
    });

    expect(result.data?.name).toBe('a'.repeat(30));
  });
});

describe('asset link on read schemas', () => {
  const timestamps = {
    createdAt: '2026-11-01T00:00:00+00:00',
    updatedAt: '2026-11-01T00:00:00+00:00',
  };
  const line = {
    id: ASSET_ID,
    name: 'Loyer',
    amount: 800,
    kind: 'expense',
    recurrence: 'fixed',
    savingsGoalId: null,
    ...timestamps,
  };

  it('should read a budget line without assetId as unlinked (older backend)', () => {
    const result = budgetLineSchema.parse({
      ...line,
      budgetId: CATEGORY_ID,
      templateLineId: null,
      isManuallyAdjusted: false,
      checkedAt: null,
    });

    expect(result.assetId).toBeNull();
  });

  it('should read a template line without assetId as unlinked (older backend)', () => {
    const result = templateLineSchema.parse({
      ...line,
      templateId: CATEGORY_ID,
      description: '',
    });

    expect(result.assetId).toBeNull();
  });
});

describe('net worth read contract (PUL-377)', () => {
  // CA1: Livret saisi à 10 000, Épargne mensuelle de 500 pointée depuis.
  const livret = {
    id: '11111111-1111-4111-8111-111111111111',
    categoryId: '22222222-2222-4222-8222-222222222222',
    name: 'Livret',
    currency: 'CHF',
    direction: 'own',
    inPulpe: false,
    archivedAt: null,
    latestValue: 10_500,
    recordedValue: 10_000,
    latestRecordedAt: '2026-11-03T10:00:00.000Z',
    convertedValue: 10_500,
    suggestion: null,
  };
  const payload = {
    success: true,
    data: {
      totals: {
        baseCurrency: 'CHF',
        gross: 10_500,
        debts: 8_000,
        net: 2_500,
        incomplete: false,
      },
      categories: [{ id: livret.categoryId, name: 'Épargne', total: 10_500 }],
      assets: [livret],
    },
  };

  it('should read the up-to-date value and the last entry', () => {
    const [asset] = netWorthResponseSchema.parse(payload).data.assets;

    expect(asset.latestValue).toBe(10_500);
    expect(asset.recordedValue).toBe(10_000);
    expect(asset.suggestion).toBeNull();
  });

  it('should read an asset without the deprecated suggestion key', () => {
    const { suggestion: _, ...withoutSuggestion } = livret;

    expect(assetSchema.safeParse(withoutSuggestion).success).toBe(true);
  });

  it('should still read for an installed app that knows no recordedValue (CA18)', () => {
    // The shape iOS 1.14.x and Android parse: no `recordedValue`, loose object.
    const installedAssetSchema = assetSchema.omit({ recordedValue: true });
    const asset = installedAssetSchema.parse(livret);

    expect(asset.latestValue).toBe(10_500);
    expect(asset.suggestion).toBeNull();
  });
});

describe('separated accounts read contract (PUL-389)', () => {
  // What a v0.67.0 server sends: no flag, no rates, no sections.
  const olderPayload = {
    success: true,
    data: {
      totals: {
        baseCurrency: 'CHF',
        gross: 0,
        debts: 0,
        net: 0,
        incomplete: false,
      },
      categories: [],
      assets: [
        {
          id: ASSET_ID,
          categoryId: CATEGORY_ID,
          name: 'Chantier Dupont',
          currency: 'CHF',
          direction: 'own',
          inPulpe: false,
          archivedAt: null,
          latestValue: 20_000,
          recordedValue: 20_000,
          latestRecordedAt: '2026-11-01T08:00:00.000Z',
          convertedValue: 20_000,
          suggestion: null,
        },
      ],
    },
  };

  it('should read an older payload as on the budget side, without rates', () => {
    const { data } = netWorthResponseSchema.parse(olderPayload);

    expect(data.assets[0].separatedFromBudget).toBe(false);
    expect(data.rates).toEqual({});
  });

  it('should read the rates and refuse a rate that is not positive', () => {
    const withRates = (rates: unknown) => ({
      ...olderPayload,
      data: { ...olderPayload.data, rates },
    });

    expect(
      netWorthResponseSchema.parse(withRates({ EUR: 0.95 })).data.rates,
    ).toEqual({ EUR: 0.95 });
    expect(refusals(netWorthResponseSchema, withRates({ EUR: 0 }))).toEqual([
      'data.rates.EUR too_small',
    ]);
    expect(refusals(netWorthResponseSchema, withRates({ USD: 1.1 }))).toEqual([
      'data.rates unrecognized_keys USD',
    ]);
  });

  it('should read details, export and template lines without sections as none', () => {
    const detailsSections =
      budgetDetailsResponseSchema.shape.data.shape.separatedAccounts;

    expect(detailsSections.parse(undefined)).toEqual([]);
    expect(
      budgetWithDetailsSchema.shape.separatedAccounts.parse(undefined),
    ).toEqual([]);
    expect(
      templateLinesResponseSchema.parse({ success: true, data: [] })
        .separatedAccounts,
    ).toEqual([]);
  });

  it('should default the flag on create and leave it out of a patch', () => {
    expect(assetCreateSchema.parse(validCreate).separatedFromBudget).toBe(
      false,
    );
    expect(assetUpdateSchema.parse({ name: 'Chantier' })).toEqual({
      name: 'Chantier',
    });
    expect(assetUpdateSchema.parse({ separatedFromBudget: true })).toEqual({
      separatedFromBudget: true,
    });
  });
});

describe('asset budget impact contract (PUL-390)', () => {
  const october = { month: 10, year: 2026 };
  const november = { month: 11, year: 2026 };
  const ca1 = {
    success: true,
    data: {
      movementCount: 3,
      firstMonth: october,
      lastMonth: november,
      currentMonth: november,
      available: { before: 11000, after: 6000 },
    },
  };

  it('should read the CA1 payload as is', () => {
    expect(assetBudgetImpactResponseSchema.parse(ca1)).toEqual(ca1);
  });

  it('should read a payload without a budget for the current month', () => {
    const noBudget = { ...ca1, data: { ...ca1.data, available: null } };

    expect(assetBudgetImpactResponseSchema.parse(noBudget).data.available).toBe(
      null,
    );
  });

  it('should read the CA8 payload of an account without movement', () => {
    const ca8 = {
      success: true,
      data: {
        movementCount: 0,
        firstMonth: null,
        lastMonth: null,
        currentMonth: november,
        available: null,
      },
    };

    expect(assetBudgetImpactResponseSchema.parse(ca8)).toEqual(ca8);
  });

  it('should refuse a negative count and a month out of range', () => {
    const reasons = (patch: object) =>
      refusals(assetBudgetImpactResponseSchema, {
        ...ca1,
        data: { ...ca1.data, ...patch },
      });

    expect(reasons({ movementCount: -1 })).toEqual([
      'data.movementCount too_small',
    ]);
    expect(reasons({ firstMonth: { month: 13, year: 2026 } })).toEqual([
      'data.firstMonth.month too_big',
    ]);
  });

  it('should accept only true or false as the requested setting', () => {
    expect(
      assetBudgetImpactQuerySchema.parse({ separatedFromBudget: 'true' }),
    ).toEqual({ separatedFromBudget: 'true' });
    expect(
      assetBudgetImpactQuerySchema.safeParse({ separatedFromBudget: 'false' })
        .success,
    ).toBe(true);
    expect(refusals(assetBudgetImpactQuerySchema, {})).toEqual([
      'separatedFromBudget invalid_value',
    ]);
    expect(
      refusals(assetBudgetImpactQuerySchema, { separatedFromBudget: 'oui' }),
    ).toEqual(['separatedFromBudget invalid_value']);
  });
});

describe('creation with « Son argent est sur » and the budget answer (PUL-388)', () => {
  const separated = {
    ...validCreate,
    name: 'Chantier Dupont',
    value: 20_000,
    separatedFromBudget: true,
  };

  it('should accept a creation with a holding account', () => {
    expect(
      assetCreateSchema.safeParse({
        ...separated,
        holdingAccountId: OTHER_ASSET_ID,
      }).success,
    ).toBe(true);
  });

  it.each([false, true])(
    'should accept a funded creation answered fundedFromBudget %s',
    (fundedFromBudget) => {
      expect(
        assetCreateSchema.safeParse({
          ...separated,
          value: 3_000,
          fundedFromAssetId: OTHER_ASSET_ID,
          fundedFromBudget,
          holdingAccountId: OTHER_ASSET_ID,
        }).success,
      ).toBe(true);
    },
  );

  it('should accept a creation without either field (installed apps)', () => {
    expect(assetCreateSchema.safeParse(separated).success).toBe(true);
  });

  it('should refuse a holding account that is not a uuid and an answer that is not a boolean', () => {
    expect(
      refusals(assetCreateSchema, { ...separated, holdingAccountId: 'abc' }),
    ).toEqual(['holdingAccountId invalid_format']);
    expect(
      refusals(assetCreateSchema, { ...separated, fundedFromBudget: 'oui' }),
    ).toEqual(['fundedFromBudget invalid_type']);
  });
});

describe('holdingAccountId (« Son argent est sur »)', () => {
  const record = {
    id: ASSET_ID,
    categoryId: CATEGORY_ID,
    name: 'Chantier Dupont',
    currency: 'CHF',
    direction: 'own',
    inPulpe: false,
    archivedAt: null,
  };

  it('should read a uuid, null and an older payload without the key', () => {
    expect(
      assetRecordSchema.parse({ ...record, holdingAccountId: OTHER_ASSET_ID })
        .holdingAccountId,
    ).toBe(OTHER_ASSET_ID);
    expect(
      assetRecordSchema.parse({ ...record, holdingAccountId: null })
        .holdingAccountId,
    ).toBeNull();
    expect(assetRecordSchema.parse(record).holdingAccountId).toBeUndefined();
  });

  it('should refuse a holding account that is not a uuid', () => {
    expect(
      refusals(assetRecordSchema, { ...record, holdingAccountId: 'abc' }),
    ).toEqual(['holdingAccountId invalid_format']);
    expect(refusals(assetUpdateSchema, { holdingAccountId: 'abc' })).toEqual([
      'holdingAccountId invalid_format',
    ]);
  });

  it('should let a patch clear the link', () => {
    expect(assetUpdateSchema.parse({ holdingAccountId: null })).toEqual({
      holdingAccountId: null,
    });
  });
});

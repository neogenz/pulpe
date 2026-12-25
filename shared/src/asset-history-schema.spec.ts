import { describe, expect, it } from 'vitest';
import {
  assetCreateSchema,
  assetHistoryEntrySchema,
  assetHistoryQuerySchema,
  assetHistoryResponseSchema,
  assetTransferCreateSchema,
  assetTransferResponseSchema,
  assetTransferUpdateSchema,
} from '../schemas.js';
import { refusals } from './test-helpers.js';

const ID = '550e8400-e29b-41d4-a716-446655440002';
const CURSOR = `1793786400000.1.${ID}`;

describe('assetHistoryQuerySchema', () => {
  it('defaults to a page of 30 without a cursor', () => {
    expect(assetHistoryQuerySchema.parse({})).toEqual({ limit: 30 });
  });

  it('coerces the limit and keeps the cursor of the previous page', () => {
    expect(
      assetHistoryQuerySchema.parse({ limit: '2', cursor: CURSOR }),
    ).toEqual({ limit: 2, cursor: CURSOR });
  });

  it.each([
    ['0', 'too_small'],
    ['101', 'too_big'],
    ['2.5', 'invalid_type'],
    ['abc', 'invalid_type'],
  ])('rejects the limit %s', (limit, code) => {
    expect(refusals(assetHistoryQuerySchema, { limit })).toEqual([
      `limit ${code}`,
    ]);
  });

  it.each([
    'abc',
    `1793786400000.2.${ID}`,
    `-1.0.${ID}`,
    '1793786400000.0.not-a-uuid',
    `${CURSOR}.extra`,
  ])('rejects the cursor %s', (cursor) => {
    expect(refusals(assetHistoryQuerySchema, { cursor })).toEqual([
      'cursor invalid_format',
    ]);
  });
});

describe('assetHistoryEntrySchema', () => {
  it('reads an entry and a movement, the movement without a rate or still counted', () => {
    expect(
      assetHistoryEntrySchema.safeParse({
        type: 'snapshot',
        id: ID,
        at: '2026-11-01T08:00:00.000Z',
        value: 5000,
      }).success,
    ).toBe(true);
    expect(
      assetHistoryEntrySchema.safeParse({
        type: 'movement',
        id: ID,
        at: '2026-11-05T10:00:00.000Z',
        name: 'Restaurant',
        effect: null,
        supersededAt: null,
      }).success,
    ).toBe(true);
  });

  it('rejects a movement without its effect', () => {
    expect(
      refusals(assetHistoryEntrySchema, {
        type: 'movement',
        id: ID,
        at: '2026-11-05T10:00:00.000Z',
        name: 'Restaurant',
        supersededAt: null,
      }),
    ).toEqual(['effect invalid_type']);
  });
});

describe('assetHistoryEntrySchema: transfer (PUL-393)', () => {
  const movement = {
    type: 'movement',
    id: ID,
    at: '2026-11-12T09:00:00.000Z',
    name: 'Virement vers Revolut',
    effect: -600,
    supersededAt: null,
  };
  const transfer = {
    id: ID,
    fromAssetId: ID,
    toAssetId: ID,
    amount: 600,
    transferredAt: '2026-11-12T09:00:00.000Z',
    isCreation: false,
    label: { kind: 'to', name: 'Revolut', nameStartsWithVowel: false },
  };

  it('reads a movement with and without a transfer', () => {
    expect(
      assetHistoryEntrySchema.safeParse({ ...movement, transfer }).success,
    ).toBe(true);
    expect(assetHistoryEntrySchema.safeParse(movement).success).toBe(true);
  });

  it('reads a deleted account as a null name', () => {
    const label = { kind: 'from', name: null, nameStartsWithVowel: false };

    expect(
      assetHistoryEntrySchema.safeParse({
        ...movement,
        transfer: { ...transfer, toAssetId: null, label },
      }).success,
    ).toBe(true);
  });

  it.each([
    [
      { kind: 'other', name: 'Revolut', nameStartsWithVowel: false },
      'kind invalid_value',
    ],
    [{ kind: 'to', name: 'Revolut' }, 'nameStartsWithVowel invalid_type'],
  ])('rejects the label %o', (label, reason) => {
    expect(
      refusals(assetHistoryEntrySchema, {
        ...movement,
        transfer: { ...transfer, label },
      }),
    ).toEqual([`transfer.label.${reason}`]);
  });
});

describe('asset transfer schemas (PUL-393)', () => {
  const create = { fromAssetId: ID, toAssetId: ID, amount: 600 };

  it('creates a transfer, its date optional', () => {
    expect(assetTransferCreateSchema.safeParse(create).success).toBe(true);
    expect(
      assetTransferCreateSchema.safeParse({
        ...create,
        transferredAt: '2026-11-10T23:00:00.000Z',
      }).success,
    ).toBe(true);
  });

  it.each([
    [{ fromAssetId: ID, amount: 600 }, 'toAssetId invalid_type'],
    [{ ...create, amount: 0 }, 'amount too_small'],
    [{ ...create, isCreation: true }, 'unrecognized_keys isCreation'],
  ])('refuses the creation %o', (body, reason) => {
    expect(refusals(assetTransferCreateSchema, body)).toEqual([reason]);
  });

  it('refuses an empty patch, and reads null as « now »', () => {
    expect(refusals(assetTransferUpdateSchema, {})).toEqual([
      'custom Au moins un champ à modifier est requis.',
    ]);
    expect(
      assetTransferUpdateSchema.safeParse({ transferredAt: null }).success,
    ).toBe(true);
    expect(assetTransferUpdateSchema.safeParse({ amount: 700 }).success).toBe(
      true,
    );
  });

  it('wraps a transfer in the success envelope', () => {
    expect(
      assetTransferResponseSchema.safeParse({
        success: true,
        data: {
          id: ID,
          fromAssetId: ID,
          toAssetId: null,
          amount: 600,
          transferredAt: '2026-11-12T09:00:00.000Z',
          isCreation: true,
        },
      }).success,
    ).toBe(true);
  });

  it('asks an account to fund a new separated account by uuid', () => {
    const asset = {
      name: 'Chantier Martin',
      categoryId: ID,
      currency: 'CHF',
      direction: 'own',
      value: 3000,
      separatedFromBudget: true,
    };

    expect(
      assetCreateSchema.safeParse({ ...asset, fundedFromAssetId: ID }).success,
    ).toBe(true);
    expect(
      refusals(assetCreateSchema, { ...asset, fundedFromAssetId: 'x' }),
    ).toEqual(['fundedFromAssetId invalid_format']);
  });
});

const ASSET = {
  id: ID,
  categoryId: ID,
  name: 'Compte courant',
  currency: 'CHF',
  direction: 'own',
  inPulpe: true,
  archivedAt: null,
  latestValue: 3800,
  recordedValue: 5000,
  latestRecordedAt: '2026-11-01T08:00:00.000Z',
  convertedValue: 3800,
  suggestion: null,
};

const page = (extra: Record<string, unknown>) => ({
  success: true,
  data: { asset: ASSET, entries: [], nextCursor: null, ...extra },
});

describe('assetHistoryResponseSchema: monthEndProjection (PUL-380)', () => {
  it('reads « Fin novembre : 8 000 »', () => {
    const result = assetHistoryResponseSchema.parse(
      page({ monthEndProjection: { month: 11, year: 2026, value: 8000 } }),
    );

    expect(result.data.monthEndProjection).toEqual({
      month: 11,
      year: 2026,
      value: 8000,
    });
  });

  it('reads nothing to come as null, and a server without the field as absent', () => {
    expect(
      assetHistoryResponseSchema.safeParse(page({ monthEndProjection: null }))
        .success,
    ).toBe(true);
    expect(assetHistoryResponseSchema.safeParse(page({})).success).toBe(true);
  });

  it.each([
    [{ month: 0, year: 2026, value: 1 }, 'month too_small'],
    [{ month: 13, year: 2026, value: 1 }, 'month too_big'],
    [{ month: 11, year: 2026 }, 'value invalid_type'],
    [{ month: 11, year: 2026, value: '8000' }, 'value invalid_type'],
  ])('rejects the projection %o', (monthEndProjection, reason) => {
    expect(
      refusals(assetHistoryResponseSchema, page({ monthEndProjection })),
    ).toEqual([`data.monthEndProjection.${reason}`]);
  });
});

describe('assetHistoryResponseSchema', () => {
  it('reads the asset as GET /v1/assets does, a page and the last page marker', () => {
    const result = assetHistoryResponseSchema.safeParse({
      success: true,
      data: {
        asset: {
          id: ID,
          categoryId: ID,
          name: 'Compte courant',
          currency: 'CHF',
          direction: 'own',
          inPulpe: true,
          archivedAt: null,
          latestValue: 9420,
          recordedValue: 5000,
          latestRecordedAt: '2026-11-01T08:00:00.000Z',
          convertedValue: 9420,
          suggestion: null,
        },
        entries: [],
        nextCursor: null,
      },
    });

    expect(result.success).toBe(true);
  });
});

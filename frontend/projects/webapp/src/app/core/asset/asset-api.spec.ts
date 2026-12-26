import { TestBed } from '@angular/core/testing';
import { provideApiForTest, testRoutes } from '@app/testing/api-testing';
import { buildAsset, buildNetWorth } from '@app/testing/net-worth-fixtures';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AssetApi } from './asset-api';

const ASSET_ID = '68c73361-c59b-4ce4-9e6a-0843505a08d5';
const CATEGORY_ID = '0b1c8a66-6f4e-4f55-9f2d-2f3c6a0c1d11';
const TRANSFER_ID = '33333333-3333-4333-8333-333333333333';
const CURSOR = `1762000000000.1.${ASSET_ID}`;

const asset = buildAsset({ id: ASSET_ID, categoryId: CATEGORY_ID });
const history = { asset, entries: [], nextCursor: null };
const cash = {
  name: 'Cash',
  categoryId: CATEGORY_ID,
  currency: 'CHF' as const,
  direction: 'own' as const,
  inPulpe: false,
  separatedFromBudget: false,
};
const newAsset = { ...cash, value: 150 };
const savedAsset = { ...cash, id: ASSET_ID, archivedAt: null };
const pair = {
  fromAssetId: '11111111-1111-4111-8111-111111111111',
  toAssetId: '22222222-2222-4222-8222-222222222222',
  amount: 600,
};
const transfer = {
  id: TRANSFER_ID,
  ...pair,
  transferredAt: '2026-11-12T09:00:00.000Z',
  isCreation: false,
};
const snapshots = { items: [{ assetId: ASSET_ID, value: -300 }] };

describe('AssetApi', () => {
  let api: AssetApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideApiForTest()] });
    api = TestBed.inject(AssetApi);
  });

  testRoutes([
    {
      call: () => api.getNetWorth$(),
      sends: 'GET /assets',
      answer: {
        success: true,
        data: buildNetWorth([asset], { gross: 1000, debts: 250, net: 750 }, [
          { id: CATEGORY_ID, name: 'Comptes', total: 1000 },
        ]),
      },
    },
    {
      call: () => api.getHistory$(ASSET_ID),
      sends: `GET /assets/${ASSET_ID}/history`,
      answer: { success: true, data: history },
    },
    {
      call: () => api.getHistory$(ASSET_ID, CURSOR),
      sends: `GET /assets/${ASSET_ID}/history?cursor=${CURSOR}`,
      answer: { success: true, data: history },
    },
    {
      call: () => api.create$(newAsset),
      sends: 'POST /assets',
      body: newAsset,
      answer: { success: true, data: savedAsset },
    },
    {
      call: () => api.update$(ASSET_ID, { archived: true }),
      sends: `PATCH /assets/${ASSET_ID}`,
      body: { archived: true },
      answer: { success: true, data: savedAsset },
    },
    {
      call: () => api.budgetImpact$(ASSET_ID, true),
      sends: `GET /assets/${ASSET_ID}/budget-impact?separatedFromBudget=true`,
      answer: {
        success: true,
        data: {
          movementCount: 3,
          firstMonth: { month: 10, year: 2026 },
          lastMonth: { month: 11, year: 2026 },
          currentMonth: { month: 11, year: 2026 },
          available: { before: 11000, after: 6000 },
        },
      },
    },
    {
      call: () => api.recordSnapshots$(snapshots),
      sends: 'POST /assets/snapshots',
      body: snapshots,
      answer: {
        success: true,
        data: { recordedAt: '2026-11-03T10:00:00.000Z' },
      },
    },
    {
      call: () => api.delete$(ASSET_ID),
      sends: `DELETE /assets/${ASSET_ID}`,
      answer: { success: true, message: 'deleted' },
    },
    {
      call: () => api.createCategory$({ name: 'Crypto' }),
      sends: 'POST /asset-categories',
      body: { name: 'Crypto' },
      answer: { success: true, data: { id: CATEGORY_ID, name: 'Crypto' } },
    },
    {
      call: () => api.updateCategory$(CATEGORY_ID, { name: 'Placements' }),
      sends: `PATCH /asset-categories/${CATEGORY_ID}`,
      body: { name: 'Placements' },
      answer: {
        success: true,
        data: { id: CATEGORY_ID, name: 'Placements' },
      },
    },
    {
      call: () => api.createTransfer$(pair),
      sends: 'POST /assets/transfers',
      body: pair,
      answer: { success: true, data: transfer },
    },
    {
      call: () => api.updateTransfer$(TRANSFER_ID, { amount: 700 }),
      sends: `PATCH /assets/transfers/${TRANSFER_ID}`,
      body: { amount: 700 },
      answer: { success: true, data: { ...transfer, amount: 700 } },
    },
    {
      call: () => api.deleteTransfer$(TRANSFER_ID),
      sends: `DELETE /assets/transfers/${TRANSFER_ID}`,
      answer: { success: true, message: 'deleted' },
    },
  ]);

  it('update$ refuses an empty patch before any request', async () => {
    await expect(
      firstValueFrom(api.update$(ASSET_ID, {})),
    ).rejects.toMatchObject({ code: 'ZOD_PARSE_ERROR' });
  });
});

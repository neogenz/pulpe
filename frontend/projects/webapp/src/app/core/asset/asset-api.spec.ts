import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import type { NetWorth } from 'pulpe-shared';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { BudgetApi } from '@core/budget/budget-api';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { AssetApi } from './asset-api';

const BASE_URL = 'http://localhost:3000/api/v1';
const ASSET_ID = '68c73361-c59b-4ce4-9e6a-0843505a08d5';
const CATEGORY_ID = '0b1c8a66-6f4e-4f55-9f2d-2f3c6a0c1d11';

const netWorth: NetWorth = {
  totals: {
    baseCurrency: 'CHF',
    gross: 1000,
    debts: 250,
    net: 750,
    incomplete: false,
  },
  categories: [{ id: CATEGORY_ID, name: 'Comptes', total: 1000 }],
  assets: [
    {
      id: ASSET_ID,
      categoryId: CATEGORY_ID,
      name: 'UBS',
      currency: 'CHF',
      direction: 'own',
      inPulpe: true,
      separatedFromBudget: false,
      archivedAt: null,
      recordedValue: 1000,
      latestValue: 1000,
      latestRecordedAt: '2026-11-03T10:00:00.000Z',
      convertedValue: 1000,
      suggestion: null,
    },
  ],
  rates: {},
};

describe('AssetApi', () => {
  let api: AssetApi;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        AssetApi,
        { provide: PostHogService, useValue: createMockPostHogService() },
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => BASE_URL },
        },
      ],
    });

    api = TestBed.inject(AssetApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('getNetWorth$ GETs /assets and parses the totals, categories and assets', async () => {
    const response = firstValueFrom(api.getNetWorth$());

    const req = httpTesting.expectOne(`${BASE_URL}/assets`);
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: netWorth });

    expect((await response).data).toEqual(netWorth);
  });

  it('getHistory$ GETs the first page, then the page after a cursor', async () => {
    const page = { asset: netWorth.assets[0], entries: [], nextCursor: null };
    const first = firstValueFrom(api.getHistory$(ASSET_ID));
    httpTesting
      .expectOne(`${BASE_URL}/assets/${ASSET_ID}/history`)
      .flush({ success: true, data: page });
    expect((await first).data).toEqual(page);

    const cursor = `1762000000000.1.${ASSET_ID}`;
    const next = firstValueFrom(api.getHistory$(ASSET_ID, cursor));
    httpTesting
      .expectOne(`${BASE_URL}/assets/${ASSET_ID}/history?cursor=${cursor}`)
      .flush({ success: true, data: page });
    await next;
  });

  it('create$ POSTs the asset with its first value', async () => {
    const body = {
      name: 'Cash',
      categoryId: CATEGORY_ID,
      currency: 'CHF' as const,
      direction: 'own' as const,
      inPulpe: false,
      separatedFromBudget: false,
      value: 150,
    };
    const response = firstValueFrom(api.create$(body));

    const req = httpTesting.expectOne(`${BASE_URL}/assets`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({
      success: true,
      data: { ...netWorth.assets[0], name: 'Cash', inPulpe: false },
    });

    expect((await response).data.name).toBe('Cash');
  });

  it.each([true, false, undefined])(
    'create$ with fundedFromBudget %s marks the budget stale only for « Oui »',
    async (fundedFromBudget) => {
      const budgets = TestBed.inject(BudgetApi).cache;
      const before = budgets.version();
      const response = firstValueFrom(
        api.create$({
          name: 'Chantier Martin',
          categoryId: CATEGORY_ID,
          currency: 'CHF',
          direction: 'own',
          inPulpe: false,
          separatedFromBudget: true,
          value: 3000,
          ...(fundedFromBudget !== undefined && { fundedFromBudget }),
        }),
      );
      httpTesting
        .expectOne(`${BASE_URL}/assets`)
        .flush({ success: true, data: netWorth.assets[0] });
      await response;

      if (fundedFromBudget === true) {
        expect(budgets.version()).toBeGreaterThan(before);
      } else {
        expect(budgets.version()).toBe(before);
      }
    },
  );

  it('update$ PATCHes only the given fields', async () => {
    const response = firstValueFrom(api.update$(ASSET_ID, { archived: true }));

    const req = httpTesting.expectOne(`${BASE_URL}/assets/${ASSET_ID}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ archived: true });
    req.flush({ success: true, data: netWorth.assets[0] });

    await response;
  });

  it('update$ marks budgets and templates stale only when the side or the name changes', async () => {
    const budgets = TestBed.inject(BudgetApi).cache;
    const templates = TestBed.inject(BudgetTemplatesApi).cache;
    const patch = async (updates: {
      name?: string;
      archived?: boolean;
      separatedFromBudget?: boolean;
    }) => {
      const response = firstValueFrom(api.update$(ASSET_ID, updates));
      httpTesting
        .expectOne(`${BASE_URL}/assets/${ASSET_ID}`)
        .flush({ success: true, data: netWorth.assets[0] });
      await response;
    };

    const before = [budgets.version(), templates.version()];
    await patch({ archived: true });
    expect([budgets.version(), templates.version()]).toEqual(before);

    await patch({ name: 'UBS Pro' });
    expect(budgets.version()).toBeGreaterThan(before[0]);
    expect(templates.version()).toBeGreaterThan(before[1]);

    const afterRename = [budgets.version(), templates.version()];
    await patch({ separatedFromBudget: true });
    expect(budgets.version()).toBeGreaterThan(afterRename[0]);
    expect(templates.version()).toBeGreaterThan(afterRename[1]);
  });

  it('budgetImpact$ GETs the dry run with the setting about to be saved', async () => {
    const impact = {
      movementCount: 3,
      firstMonth: { month: 10, year: 2026 },
      lastMonth: { month: 11, year: 2026 },
      currentMonth: { month: 11, year: 2026 },
      available: { before: 11000, after: 6000 },
    };
    const response = firstValueFrom(api.budgetImpact$(ASSET_ID, true));

    const req = httpTesting.expectOne(
      `${BASE_URL}/assets/${ASSET_ID}/budget-impact?separatedFromBudget=true`,
    );
    expect(req.request.method).toBe('GET');
    req.flush({ success: true, data: impact });

    expect((await response).data).toEqual(impact);
  });

  it('update$ refuses an empty patch before any request', async () => {
    await expect(
      firstValueFrom(api.update$(ASSET_ID, {})),
    ).rejects.toMatchObject({ code: 'ZOD_PARSE_ERROR' });
  });

  it('recordSnapshots$ POSTs a batch of values and returns the shared date', async () => {
    const items = [{ assetId: ASSET_ID, value: -300 }];
    const response = firstValueFrom(api.recordSnapshots$({ items }));

    const req = httpTesting.expectOne(`${BASE_URL}/assets/snapshots`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ items });
    req.flush({
      success: true,
      data: { recordedAt: '2026-11-03T10:00:00.000Z' },
    });

    expect((await response).data.recordedAt).toBe('2026-11-03T10:00:00.000Z');
  });

  it('delete$ DELETEs the asset', async () => {
    const response = firstValueFrom(api.delete$(ASSET_ID));

    const req = httpTesting.expectOne(`${BASE_URL}/assets/${ASSET_ID}`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, message: 'deleted' });

    expect((await response).success).toBe(true);
  });

  it('delete$ marks budgets and templates stale, since their links to it are gone', async () => {
    const budgetVersion = TestBed.inject(BudgetApi).cache.version();
    const templatesVersion = TestBed.inject(BudgetTemplatesApi).cache.version();
    const response = firstValueFrom(api.delete$(ASSET_ID));

    httpTesting
      .expectOne(`${BASE_URL}/assets/${ASSET_ID}`)
      .flush({ success: true, message: 'deleted' });
    await response;

    expect(TestBed.inject(BudgetApi).cache.version()).toBeGreaterThan(
      budgetVersion,
    );
    expect(TestBed.inject(BudgetTemplatesApi).cache.version()).toBeGreaterThan(
      templatesVersion,
    );
  });

  it('manages categories under /asset-categories', async () => {
    const created = firstValueFrom(api.createCategory$({ name: 'Crypto' }));
    const createReq = httpTesting.expectOne(`${BASE_URL}/asset-categories`);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({ name: 'Crypto' });
    createReq.flush({
      success: true,
      data: { id: CATEGORY_ID, name: 'Crypto' },
    });
    expect((await created).data.id).toBe(CATEGORY_ID);

    const renamed = firstValueFrom(
      api.updateCategory$(CATEGORY_ID, { name: 'Placements' }),
    );
    const renameReq = httpTesting.expectOne(
      `${BASE_URL}/asset-categories/${CATEGORY_ID}`,
    );
    expect(renameReq.request.method).toBe('PATCH');
    renameReq.flush({
      success: true,
      data: { id: CATEGORY_ID, name: 'Placements' },
    });
    expect((await renamed).data.name).toBe('Placements');
  });

  describe('transfers (PUL-393)', () => {
    const FROM = '11111111-1111-4111-8111-111111111111';
    const TO = '22222222-2222-4222-8222-222222222222';
    const TRANSFER_ID = '33333333-3333-4333-8333-333333333333';
    const transfer = {
      id: TRANSFER_ID,
      fromAssetId: FROM,
      toAssetId: TO,
      amount: 600,
      transferredAt: '2026-11-12T09:00:00.000Z',
      isCreation: false,
    };

    it('createTransfer$ POSTs the pair and the amount, without a date for today', async () => {
      const response = firstValueFrom(
        api.createTransfer$({ fromAssetId: FROM, toAssetId: TO, amount: 600 }),
      );
      const req = httpTesting.expectOne(`${BASE_URL}/assets/transfers`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        fromAssetId: FROM,
        toAssetId: TO,
        amount: 600,
      });
      req.flush({ success: true, data: transfer });
      expect((await response).data.id).toBe(TRANSFER_ID);
    });

    it('updateTransfer$ PATCHes the given fields only', async () => {
      const response = firstValueFrom(
        api.updateTransfer$(TRANSFER_ID, { amount: 700 }),
      );
      const req = httpTesting.expectOne(
        `${BASE_URL}/assets/transfers/${TRANSFER_ID}`,
      );
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ amount: 700 });
      req.flush({ success: true, data: { ...transfer, amount: 700 } });
      expect((await response).data.amount).toBe(700);
    });

    it('deleteTransfer$ DELETEs it and leaves the budget cache alone', async () => {
      const budgetCache = TestBed.inject(BudgetApi).cache;
      budgetCache.set(['budget', 'details', 'x'], {});
      const response = firstValueFrom(api.deleteTransfer$(TRANSFER_ID));
      const req = httpTesting.expectOne(
        `${BASE_URL}/assets/transfers/${TRANSFER_ID}`,
      );
      expect(req.request.method).toBe('DELETE');
      req.flush({ success: true, message: 'deleted' });
      await response;
      expect(budgetCache.get(['budget', 'details', 'x'])?.fresh).toBe(true);
    });
  });

  it('clearCache wipes every cached entry', () => {
    api.cache.set(['assets', 'net-worth'], netWorth);

    api.clearCache();

    expect(api.cache.get(['assets', 'net-worth'])).toBeNull();
  });

  // Checking a prévision from the budget moves the asset's value (CA12).
  it('marks the asset cache stale when the budget cache version changes', () => {
    api.cache.set(['assets', 'net-worth'], netWorth);

    TestBed.inject(BudgetApi).cache.invalidate(['budget', 'details']);
    TestBed.flushEffects();

    expect(api.cache.get(['assets', 'net-worth'])?.fresh).toBe(false);
  });
});

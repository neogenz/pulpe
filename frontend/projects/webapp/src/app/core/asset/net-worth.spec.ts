import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApplicationRef, provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import type { NetWorth } from 'pulpe-shared';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { BudgetApi } from '@core/budget/budget-api';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { AssetApi } from './asset-api';
import { injectNetWorthResource, readNetWorth } from './net-worth';

const ASSETS_URL = 'http://localhost:3000/api/v1/assets';

const netWorthWorth = (value: number): NetWorth => ({
  totals: {
    baseCurrency: 'CHF',
    gross: value,
    debts: 0,
    net: value,
    incomplete: false,
  },
  categories: [],
  assets: [
    {
      id: '68c73361-c59b-4ce4-9e6a-0843505a08d5',
      categoryId: '0b1c8a66-6f4e-4f55-9f2d-2f3c6a0c1d11',
      name: 'Chantier',
      currency: 'CHF',
      direction: 'own',
      inPulpe: false,
      separatedFromBudget: true,
      archivedAt: null,
      recordedValue: value,
      latestValue: value,
      latestRecordedAt: '2026-12-07T10:00:00.000Z',
      convertedValue: value,
      suggestion: null,
    },
  ],
  rates: {},
});

describe('readNetWorth', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PostHogService, useValue: createMockPostHogService() },
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => 'http://localhost:3000/api/v1' },
        },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('joins the page re-read after a pointing: one GET /assets, with the new values', async () => {
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    TestBed.tick();
    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthWorth(20_000) });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(page.value()?.totals.net).toBe(20_000);

    // A pointing writes to the budget; the page re-reads on the next tick.
    TestBed.inject(BudgetApi).cache.invalidate(['budget', 'details']);
    const read = readNetWorth(TestBed.inject(AssetApi));
    TestBed.tick();

    const requests = httpTesting.match(ASSETS_URL);
    expect(requests).toHaveLength(1);
    requests[0].flush({ success: true, data: netWorthWorth(17_000) });
    expect((await read).totals.net).toBe(17_000);
    await TestBed.inject(ApplicationRef).whenStable();
    expect(page.value()?.totals.net).toBe(17_000);
  });
});

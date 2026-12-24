import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  ApplicationRef,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import type { NetWorth } from 'pulpe-shared';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { MoneyCache } from '@core/cache/money-cache';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { AssetApi } from './asset-api';
import { injectNetWorthResource, readNetWorth } from './net-worth';

const ASSETS_URL = 'http://localhost:3000/api/v1/assets';

const netWorthOf = (value: number): NetWorth => ({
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

describe('the shared net-worth read', () => {
  let httpTesting: HttpTestingController;
  const isFlagOn = signal(true);
  const flagsVersion = signal(0);

  beforeEach(() => {
    isFlagOn.set(true);
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockImplementation(() => {
      flagsVersion();
      return isFlagOn();
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PostHogService, useValue: postHog },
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

  it('asks for nothing while the flag is off, then loads when it turns on', async () => {
    isFlagOn.set(false);
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    TestBed.tick();
    httpTesting.expectNone(ASSETS_URL);
    expect(page.value()).toBeUndefined();

    isFlagOn.set(true);
    TestBed.tick();
    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(20_000) });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(page.value()?.totals.net).toBe(20_000);
  });

  it('keeps its request in flight when PostHog refreshes unchanged flags', async () => {
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    TestBed.tick();
    const request = httpTesting.expectOne(ASSETS_URL);

    flagsVersion.update((version) => version + 1);
    TestBed.tick();

    expect(request.cancelled).toBe(false);
    httpTesting.expectNone(ASSETS_URL);
    request.flush({ success: true, data: netWorthOf(20_000) });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(page.value()?.totals.net).toBe(20_000);
  });

  it('answers every reader with one GET /assets after a pointing', async () => {
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    const dialog = TestBed.runInInjectionContext(() =>
      injectNetWorthResource(),
    );
    TestBed.tick();
    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(20_000) });
    await TestBed.inject(ApplicationRef).whenStable();

    TestBed.inject(MoneyCache).checked();
    TestBed.tick();

    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(17_000) });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(page.value()?.totals.net).toBe(17_000);
    expect(dialog.value()?.totals.net).toBe(17_000);
  });

  it('asks the server on a direct read, and shows its answer without a second request', async () => {
    const cache = TestBed.inject(MoneyCache);
    cache.set(['assets', 'net-worth'], netWorthOf(20_000));
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();

    const read = readNetWorth(TestBed.inject(AssetApi), cache);
    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(17_000) });
    await read;

    expect(page.value()?.totals.net).toBe(17_000);
  });
});

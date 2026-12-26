import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpTestingController } from '@angular/common/http/testing';
import { buildAsset, buildNetWorth } from '@app/testing/net-worth-fixtures';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { MoneyCache } from '@core/cache/money-cache';
import { API_URL, provideApiForTest } from '@app/testing/api-testing';
import { AssetApi } from './asset-api';
import { injectNetWorthResource, readNetWorth } from './net-worth';
import { settled } from '@app/testing/settled';

const ASSETS_URL = `${API_URL}/assets`;

const netWorthOf = (value: number) =>
  buildNetWorth(
    [
      buildAsset({
        separatedFromBudget: true,
        recordedValue: value,
        latestValue: value,
        convertedValue: value,
      }),
    ],
    { gross: value, net: value },
  );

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
        provideApiForTest(),
        { provide: PostHogService, useValue: postHog },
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
    await settled();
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
    await settled();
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
    await settled();

    TestBed.inject(MoneyCache).checked();
    TestBed.tick();

    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(17_000) });
    await settled();
    expect(page.value()?.totals.net).toBe(17_000);
    expect(dialog.value()?.totals.net).toBe(17_000);
  });

  it('asks the server on a direct read, and shows its answer without a second request', async () => {
    const cache = TestBed.inject(MoneyCache);
    cache.set(['assets', 'net-worth'], netWorthOf(20_000));
    const page = TestBed.runInInjectionContext(() => injectNetWorthResource());
    TestBed.tick();
    await settled();

    const read = readNetWorth(TestBed.inject(AssetApi), cache);
    httpTesting
      .expectOne(ASSETS_URL)
      .flush({ success: true, data: netWorthOf(17_000) });
    await read;

    expect(page.value()?.totals.net).toBe(17_000);
  });
});

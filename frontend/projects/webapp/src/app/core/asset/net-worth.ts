import { computed, inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { firstValueFrom, map, type Observable } from 'rxjs';
import { FEATURE_FLAGS, keptCounterpart, type NetWorth } from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';

import { MoneyCache } from '../cache/money-cache';
import { AssetApi } from './asset-api';

const NET_WORTH_KEY = ['assets', 'net-worth'];

function loadNetWorth(api: AssetApi): Observable<NetWorth> {
  return api.getNetWorth$().pipe(map((response) => response.data));
}

/** Asks the server whatever the cache holds, and shows the answer to every reader of `injectNetWorthResource`. */
export async function readNetWorth(
  api: AssetApi,
  cache: MoneyCache,
): Promise<NetWorth> {
  const netWorth = await firstValueFrom(loadNetWorth(api));
  cache.set(NET_WORTH_KEY, netWorth);
  return netWorth;
}

/**
 * The net-worth read the page, the picker and the prévision dialogs share: one
 * key, one loader, one request, and none while the `net_worth` flag is off.
 * Call it from an injection context.
 */
export function injectNetWorthResource() {
  const api = inject(AssetApi);
  const postHog = inject(PostHogService);
  // PostHog refreshes its flags often: only a flag that changes may reload.
  const isEnabled = computed(() =>
    postHog.isFeatureEnabled(FEATURE_FLAGS.NET_WORTH),
  );
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: NET_WORTH_KEY,
    params: () => (isEnabled() ? {} : undefined),
    loader: () => loadNetWorth(api),
  });
}

/**
 * `keptCounterpart` over the cached accounts, for a form whose nature or
 * « Compte » changes. Call it from an injection context.
 */
export function injectKeptCounterpart() {
  const netWorth = injectNetWorthResource();
  return (change: Parameters<typeof keptCounterpart>[1]) =>
    keptCounterpart(netWorth.value()?.assets ?? [], change);
}

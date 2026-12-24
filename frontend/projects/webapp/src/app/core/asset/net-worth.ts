import { computed, inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { firstValueFrom, map, type Observable } from 'rxjs';
import { FEATURE_FLAGS, keptCounterpart, type NetWorth } from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';

import { AssetApi, NET_WORTH_CACHE_KEY } from './asset-api';

/** The payload every `NET_WORTH_CACHE_KEY` reader stores. */
export function loadNetWorth(api: AssetApi): Observable<NetWorth> {
  return api.getNetWorth$().pipe(map((response) => response.data));
}

/**
 * After a pointing the open page re-reads the accounts too: going through the
 * cache joins that read instead of sending `GET /assets` twice.
 */
export function readNetWorth(api: AssetApi): Promise<NetWorth> {
  api.syncWithBudget();
  const cached = api.cache.get<NetWorth>(NET_WORTH_CACHE_KEY);
  if (cached?.fresh) return Promise.resolve(cached.data);
  return api.cache.deduplicate(NET_WORTH_CACHE_KEY, async () => {
    const netWorth = await firstValueFrom(loadNetWorth(api));
    api.cache.set(NET_WORTH_CACHE_KEY, netWorth);
    return netWorth;
  });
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
    cache: api.cache,
    cacheKey: NET_WORTH_CACHE_KEY,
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

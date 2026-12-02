import { inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { map, type Observable } from 'rxjs';
import { FEATURE_FLAGS, keptCounterpart, type NetWorth } from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';

import { AssetApi, NET_WORTH_CACHE_KEY } from './asset-api';

/** The payload every `NET_WORTH_CACHE_KEY` reader stores. */
export function loadNetWorth(api: AssetApi): Observable<NetWorth> {
  return api.getNetWorth$().pipe(map((response) => response.data));
}

/**
 * The net-worth read the page, the picker and the prévision dialogs share: one
 * key, one loader, one request. Call it from an injection context.
 */
export function injectNetWorthResource() {
  const api = inject(AssetApi);
  return cachedResource({
    cache: api.cache,
    cacheKey: NET_WORTH_CACHE_KEY,
    loader: () => loadNetWorth(api),
  });
}

/**
 * `keptCounterpart` over the cached accounts, for a form whose nature or
 * « Compte » changes. Call it from an injection context.
 */
export function injectKeptCounterpart() {
  const netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;
  return (change: Parameters<typeof keptCounterpart>[1]) =>
    keptCounterpart(netWorth?.value()?.assets ?? [], change);
}

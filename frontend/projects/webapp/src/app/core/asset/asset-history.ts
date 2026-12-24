import { inject } from '@angular/core';
import { firstValueFrom, map, type Observable } from 'rxjs';
import type { AssetHistory } from 'pulpe-shared';
import { MoneyCache } from '../cache/money-cache';
import { AssetApi } from './asset-api';

export const assetHistoryKey = (id: string): string[] => [
  'assets',
  'history',
  id,
];

/** The first page of an asset's history: what the detail page shows on arrival. */
export const loadAssetHistory$ = (
  api: AssetApi,
  id: string,
): Observable<AssetHistory> =>
  api.getHistory$(id).pipe(map((response) => response.data));

/**
 * Warms the detail of an asset before it is opened. A fresh entry is left alone
 * because `prefetch` refetches on every call; a failure is dropped, the click
 * then loads the page normally.
 */
export function injectAssetHistoryPrefetch(): (id: string) => void {
  const api = inject(AssetApi);
  const cache = inject(MoneyCache);
  return (id) => {
    const key = assetHistoryKey(id);
    if (cache.get(key)?.fresh) return;
    cache
      .prefetch(key, () => firstValueFrom(loadAssetHistory$(api, id)))
      .catch(() => undefined);
  };
}

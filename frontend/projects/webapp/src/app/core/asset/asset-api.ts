import { effect, inject, Service, untracked } from '@angular/core';
import { type Observable, tap } from 'rxjs';
import {
  type AssetBudgetImpactResponse,
  assetBudgetImpactResponseSchema,
  type AssetCategoryCreate,
  assetCategoryCreateSchema,
  type AssetCategoryResponse,
  assetCategoryResponseSchema,
  type AssetCategoryUpdate,
  assetCategoryUpdateSchema,
  type AssetCreate,
  assetCreateSchema,
  type AssetDeleteResponse,
  assetDeleteResponseSchema,
  type AssetHistoryResponse,
  assetHistoryResponseSchema,
  type AssetResponse,
  assetResponseSchema,
  type AssetTransferCreate,
  assetTransferCreateSchema,
  type AssetTransferResponse,
  assetTransferResponseSchema,
  type AssetTransferUpdate,
  assetTransferUpdateSchema,
  type AssetSnapshotsCreate,
  assetSnapshotsCreateSchema,
  type AssetSnapshotsResponse,
  assetSnapshotsResponseSchema,
  type AssetUpdate,
  assetUpdateSchema,
  type NetWorthResponse,
  netWorthResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { BudgetApi } from '@core/budget/budget-api';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { DataCache } from 'ngx-ziflux';

/** The entry the page and the reconciliation read, one request for both. */
export const NET_WORTH_CACHE_KEY = ['assets', 'net-worth'];

/**
 * « Mon patrimoine » client. Every figure comes from `getNetWorth$` (the
 * server computes totals, subtotals and conversions at today's rate): the web
 * only displays them. One cache, shared by the page, the reconciliation and
 * the prévision pickers.
 */
@Service()
export class AssetApi {
  readonly #api = inject(ApiClient);
  readonly #budgetApi = inject(BudgetApi);
  readonly #templatesApi = inject(BudgetTemplatesApi);
  readonly cache = new DataCache({
    name: 'assets',
    staleTime: 30_000,
    expireTime: 300_000,
  });

  #seenBudgetVersion = 0;

  constructor() {
    // An asset's value includes the checked prévisions linked to it, computed
    // server-side: any budget-domain mutation (checking one, linking one…)
    // makes it stale, so returning to the page shows it unreloaded.
    effect(() => {
      this.#budgetApi.cache.version();
      untracked(() => this.syncWithBudget());
    });
  }

  /**
   * Marks the asset cache stale for budget writes not handled yet, at once
   * instead of at the next change detection. A read started right after a
   * pointing then joins the page's re-read: a later invalidation would make
   * the page drop it and send `GET /assets` a second time.
   */
  syncWithBudget(): void {
    const version = this.#budgetApi.cache.version();
    if (version === this.#seenBudgetVersion) return;
    this.#seenBudgetVersion = version;
    this.cache.invalidate(['assets']);
  }

  clearCache(): void {
    this.cache.clear();
  }

  getNetWorth$(): Observable<NetWorthResponse> {
    return this.#api.get$('/assets', netWorthResponseSchema);
  }

  /**
   * One page of an asset's history, newest first; without `cursor`, the first.
   * Cache it under `['assets', …]`: every write that moves a value already
   * invalidates that prefix.
   */
  getHistory$(id: string, cursor?: string): Observable<AssetHistoryResponse> {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return this.#api.get$(
      `/assets/${id}/history${query}`,
      assetHistoryResponseSchema,
    );
  }

  create$(asset: AssetCreate): Observable<AssetResponse> {
    return this.#api
      .post$('/assets', asset, assetResponseSchema, assetCreateSchema)
      .pipe(
        tap(() => {
          // « Oui » writes a pointed Dépense in the current month.
          if (asset.fundedFromBudget === true) {
            this.#budgetApi.cache.invalidate(['budget']);
          }
        }),
      );
  }

  /** The figures to announce before the setting is saved; never cached. */
  budgetImpact$(
    id: string,
    separatedFromBudget: boolean,
  ): Observable<AssetBudgetImpactResponse> {
    return this.#api.get$(
      `/assets/${id}/budget-impact?separatedFromBudget=${separatedFromBudget}`,
      assetBudgetImpactResponseSchema,
    );
  }

  update$(id: string, updates: AssetUpdate): Observable<AssetResponse> {
    return this.#api
      .patch$(`/assets/${id}`, updates, assetResponseSchema, assetUpdateSchema)
      .pipe(
        tap(() => {
          // A side change moves movements and carry-overs of cached months;
          // a rename retitles the account's section in them.
          if (
            updates.separatedFromBudget === undefined &&
            updates.name === undefined
          )
            return;
          this.#budgetApi.cache.invalidate(['budget']);
          this.#templatesApi.cache.invalidate(['templates']);
        }),
      );
  }

  delete$(id: string): Observable<AssetDeleteResponse> {
    // The server unlinks the prévisions that pointed at it: cached budgets and
    // templates would otherwise send the deleted id back on their next edit.
    return this.#api.delete$(`/assets/${id}`, assetDeleteResponseSchema).pipe(
      tap(() => {
        this.#budgetApi.cache.invalidate(['budget']);
        this.#templatesApi.cache.invalidate(['templates']);
      }),
    );
  }

  /** A transfer moves no budget figure: only the asset cache is stale, which the store invalidates. */
  createTransfer$(
    transfer: AssetTransferCreate,
  ): Observable<AssetTransferResponse> {
    return this.#api.post$(
      '/assets/transfers',
      transfer,
      assetTransferResponseSchema,
      assetTransferCreateSchema,
    );
  }

  updateTransfer$(
    id: string,
    updates: AssetTransferUpdate,
  ): Observable<AssetTransferResponse> {
    return this.#api.patch$(
      `/assets/transfers/${id}`,
      updates,
      assetTransferResponseSchema,
      assetTransferUpdateSchema,
    );
  }

  deleteTransfer$(id: string): Observable<AssetDeleteResponse> {
    return this.#api.delete$(
      `/assets/transfers/${id}`,
      assetDeleteResponseSchema,
    );
  }

  recordSnapshots$(
    snapshots: AssetSnapshotsCreate,
  ): Observable<AssetSnapshotsResponse> {
    return this.#api.post$(
      '/assets/snapshots',
      snapshots,
      assetSnapshotsResponseSchema,
      assetSnapshotsCreateSchema,
    );
  }

  createCategory$(
    category: AssetCategoryCreate,
  ): Observable<AssetCategoryResponse> {
    return this.#api.post$(
      '/asset-categories',
      category,
      assetCategoryResponseSchema,
      assetCategoryCreateSchema,
    );
  }

  updateCategory$(
    id: string,
    category: AssetCategoryUpdate,
  ): Observable<AssetCategoryResponse> {
    return this.#api.patch$(
      `/asset-categories/${id}`,
      category,
      assetCategoryResponseSchema,
      assetCategoryUpdateSchema,
    );
  }
}

import { inject, Service } from '@angular/core';
import { type Observable } from 'rxjs';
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

/**
 * « Mon patrimoine » client. Every figure comes from `getNetWorth$` (the
 * server computes totals, subtotals and conversions at today's rate): the web
 * only displays them.
 */
@Service()
export class AssetApi {
  readonly #api = inject(ApiClient);

  getNetWorth$(): Observable<NetWorthResponse> {
    return this.#api.get$('/assets', netWorthResponseSchema);
  }

  /**
   * One page of an asset's history, newest first; without `cursor`, the first.
   */
  getHistory$(id: string, cursor?: string): Observable<AssetHistoryResponse> {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return this.#api.get$(
      `/assets/${id}/history${query}`,
      assetHistoryResponseSchema,
    );
  }

  create$(asset: AssetCreate): Observable<AssetResponse> {
    return this.#api.post$(
      '/assets',
      asset,
      assetResponseSchema,
      assetCreateSchema,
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
    return this.#api.patch$(
      `/assets/${id}`,
      updates,
      assetResponseSchema,
      assetUpdateSchema,
    );
  }

  delete$(id: string): Observable<AssetDeleteResponse> {
    return this.#api.delete$(`/assets/${id}`, assetDeleteResponseSchema);
  }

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

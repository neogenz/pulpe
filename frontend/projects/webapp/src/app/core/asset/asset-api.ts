import { inject, Service } from '@angular/core';
import {
  assetBudgetImpactResponseSchema,
  type AssetCategoryCreate,
  assetCategoryCreateSchema,
  assetCategoryResponseSchema,
  type AssetCategoryUpdate,
  assetCategoryUpdateSchema,
  type AssetCreate,
  assetCreateSchema,
  assetHistoryResponseSchema,
  assetResponseSchema,
  type AssetTransferCreate,
  assetTransferCreateSchema,
  assetTransferResponseSchema,
  type AssetTransferUpdate,
  assetTransferUpdateSchema,
  type AssetSnapshotsCreate,
  assetSnapshotsCreateSchema,
  assetSnapshotsResponseSchema,
  type AssetUpdate,
  assetUpdateSchema,
  netWorthResponseSchema,
  deleteResponseSchema,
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

  getNetWorth$() {
    return this.#api.get$('/assets', netWorthResponseSchema);
  }

  /**
   * One page of an asset's history, newest first; without `cursor`, the first.
   */
  getHistory$(id: string, cursor?: string) {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return this.#api.get$(
      `/assets/${id}/history${query}`,
      assetHistoryResponseSchema,
    );
  }

  create$(asset: AssetCreate) {
    return this.#api.post$(
      '/assets',
      asset,
      assetResponseSchema,
      assetCreateSchema,
    );
  }

  /** The figures to announce before the setting is saved; never cached. */
  budgetImpact$(id: string, separatedFromBudget: boolean) {
    return this.#api.get$(
      `/assets/${id}/budget-impact?separatedFromBudget=${separatedFromBudget}`,
      assetBudgetImpactResponseSchema,
    );
  }

  update$(id: string, updates: AssetUpdate) {
    return this.#api.patch$(
      `/assets/${id}`,
      updates,
      assetResponseSchema,
      assetUpdateSchema,
    );
  }

  delete$(id: string) {
    return this.#api.delete$(`/assets/${id}`, deleteResponseSchema);
  }

  createTransfer$(transfer: AssetTransferCreate) {
    return this.#api.post$(
      '/assets/transfers',
      transfer,
      assetTransferResponseSchema,
      assetTransferCreateSchema,
    );
  }

  updateTransfer$(id: string, updates: AssetTransferUpdate) {
    return this.#api.patch$(
      `/assets/transfers/${id}`,
      updates,
      assetTransferResponseSchema,
      assetTransferUpdateSchema,
    );
  }

  deleteTransfer$(id: string) {
    return this.#api.delete$(`/assets/transfers/${id}`, deleteResponseSchema);
  }

  recordSnapshots$(snapshots: AssetSnapshotsCreate) {
    return this.#api.post$(
      '/assets/snapshots',
      snapshots,
      assetSnapshotsResponseSchema,
      assetSnapshotsCreateSchema,
    );
  }

  createCategory$(category: AssetCategoryCreate) {
    return this.#api.post$(
      '/asset-categories',
      category,
      assetCategoryResponseSchema,
      assetCategoryCreateSchema,
    );
  }

  updateCategory$(id: string, category: AssetCategoryUpdate) {
    return this.#api.patch$(
      `/asset-categories/${id}`,
      category,
      assetCategoryResponseSchema,
      assetCategoryUpdateSchema,
    );
  }
}

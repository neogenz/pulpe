import { computed, inject, Service } from '@angular/core';
import { cachedMutation } from 'ngx-ziflux';
import { firstValueFrom } from 'rxjs';
import {
  API_ERROR_CODES,
  type Asset,
  type AssetCategory,
  type AssetCreate,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  type AssetUpdate,
  type NetWorthTotals,
  type TransactionCreate,
} from 'pulpe-shared';
import { isApiError } from '@core/api/api-error';
import { AssetApi } from '@core/asset/asset-api';
import {
  resolveAssetCategory,
  type CategoryChoice,
} from '@core/asset/asset-category';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { BudgetApi } from '@core/budget';
import { TransactionApi } from '@core/transaction/transaction-api';

export interface AssetCreateRequest {
  asset: Omit<AssetCreate, 'categoryId'>;
  category: CategoryChoice;
}

/** Only what changed; `value` is the new signed value of today. */
export interface AssetEditRequest {
  updates?: Pick<
    AssetUpdate,
    'name' | 'separatedFromBudget' | 'holdingAccountId'
  >;
  category?: CategoryChoice;
  value?: number;
}

/** What the transfer dialog asks the store to write. */
export type TransferWrite =
  | { kind: 'create'; transfer: AssetTransferCreate }
  | { kind: 'createCrossSide'; transaction: TransactionCreate }
  | { kind: 'update'; id: string; updates: AssetTransferUpdate }
  | { kind: 'delete'; id: string };

/**
 * « Mon patrimoine » state. Every figure is read from the API response; the
 * store only sorts assets into active and archived. Writes share one mutation
 * so any failure, including a category created before its asset failed,
 * refetches the page.
 */
@Service({ autoProvided: false })
export class NetWorthStore {
  readonly #api = inject(AssetApi);
  readonly #budgetApi = inject(BudgetApi);
  readonly #transactionApi = inject(TransactionApi);

  readonly netWorth = injectNetWorthResource();

  readonly totals = computed<NetWorthTotals | null>(
    () => this.netWorth.value()?.totals ?? null,
  );
  readonly categories = computed<AssetCategory[]>(
    () => this.netWorth.value()?.categories ?? [],
  );
  readonly assets = computed<Asset[]>(
    () => this.netWorth.value()?.assets ?? [],
  );
  readonly activeAssets = computed(() =>
    this.assets().filter((asset) => asset.archivedAt === null),
  );
  readonly archivedAssets = computed(() =>
    this.assets().filter((asset) => asset.archivedAt !== null),
  );
  readonly isEmpty = computed(() => this.assets().length === 0);

  readonly #write = cachedMutation<() => Promise<unknown>, true>({
    cache: this.#api.cache,
    invalidateKeys: () => [['assets']],
    mutationFn: async (run) => {
      await run();
      return true as const;
    },
    onError: () => this.#api.cache.invalidate(['assets']),
  });

  /** True while a write is in flight; a second one is not written meanwhile. */
  readonly isSaving = this.#write.isPending;

  refresh(): void {
    this.netWorth.reload();
  }

  addAsset({ asset, category }: AssetCreateRequest): Promise<void> {
    return this.#run(async () => {
      const categoryId = await this.#resolveCategory(category);
      await firstValueFrom(this.#api.create$({ ...asset, categoryId }));
    }, true);
  }

  /** Patches the name and the Type, then records the value: each only when present. */
  saveAsset(
    id: string,
    { updates, category, value }: AssetEditRequest,
  ): Promise<void> {
    return this.#run(async () => {
      if (updates || category) {
        const categoryId = category && (await this.#resolveCategory(category));
        await firstValueFrom(
          this.#api.update$(id, {
            ...updates,
            ...(categoryId && { categoryId }),
          }),
        );
      }
      if (value !== undefined) {
        await firstValueFrom(
          this.#api.recordSnapshots$({ items: [{ assetId: id, value }] }),
        );
      }
    }, true);
  }

  setArchived(id: string, archived: boolean): Promise<void> {
    return this.#run(() => firstValueFrom(this.#api.update$(id, { archived })));
  }

  saveTransfer(write: TransferWrite): Promise<void> {
    switch (write.kind) {
      case 'create':
        return this.addTransfer(write.transfer);
      case 'createCrossSide':
        return this.addCrossSideTransfer(write.transaction);
      case 'update':
        return this.updateTransfer(write.id, write.updates);
      case 'delete':
        return this.removeTransfer(write.id);
    }
  }

  addTransfer(transfer: AssetTransferCreate): Promise<void> {
    return this.#run(
      () => firstValueFrom(this.#api.createTransfer$(transfer)),
      true,
    );
  }

  /** A retry of a write whose answer was lost finds its own id already saved: that is a success. */
  addCrossSideTransfer(transaction: TransactionCreate): Promise<void> {
    return this.#run(async () => {
      try {
        await firstValueFrom(this.#transactionApi.create$(transaction));
      } catch (error) {
        if (
          !isApiError(error) ||
          error.code !== API_ERROR_CODES.TRANSACTION_ALREADY_EXISTS
        ) {
          throw error;
        }
      }
      this.#budgetApi.cache.invalidate(['budget']);
    }, true);
  }

  updateTransfer(id: string, updates: AssetTransferUpdate): Promise<void> {
    return this.#run(
      () => firstValueFrom(this.#api.updateTransfer$(id, updates)),
      true,
    );
  }

  removeTransfer(id: string): Promise<void> {
    return this.#run(() => firstValueFrom(this.#api.deleteTransfer$(id)), true);
  }

  deleteAsset(id: string): Promise<void> {
    return this.#run(() => firstValueFrom(this.#api.delete$(id)));
  }

  renameCategory(id: string, name: string): Promise<void> {
    return this.#run(() =>
      firstValueFrom(this.#api.updateCategory$(id, { name })),
    );
  }

  /**
   * Resolves once the write is done and the asset cache invalidated; the
   * refetch lands after. Throws on failure. Ignored while another write is in
   * flight, so a double click never records twice. With `isRefusedWhenBusy`
   * the skipped write throws instead: a form must not close as saved.
   */
  async #run(
    run: () => Promise<unknown>,
    isRefusedWhenBusy = false,
  ): Promise<void> {
    if (this.isSaving()) {
      if (isRefusedWhenBusy) throw new Error('Another write is in flight');
      return;
    }
    const done = await this.#write.mutate(run);
    if (!done) {
      throw this.#write.error() ?? new Error('Net worth write failed');
    }
  }

  #resolveCategory(choice: CategoryChoice): Promise<string> {
    return resolveAssetCategory(this.#api, this.categories(), choice);
  }
}

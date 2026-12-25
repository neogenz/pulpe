import { computed, inject, Service, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  API_ERROR_CODES,
  type Asset,
  type AssetCategory,
  type AssetCategoryChoice,
  type AssetCreate,
  type AssetTransferCreate,
  type AssetTransferUpdate,
  type AssetUpdate,
  type NetWorthTotals,
  type TransactionCreate,
} from 'pulpe-shared';
import { isApiError } from '@core/api/api-error';
import { AssetApi } from '@core/asset/asset-api';
import { resolveAssetCategory } from '@core/asset/asset-category';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { MoneyCache } from '@core/cache/money-cache';
import { TransactionApi } from '@core/transaction/transaction-api';
import { UserSettingsStore } from '@core/user-settings';

export interface AssetCreateRequest {
  asset: Omit<AssetCreate, 'categoryId'>;
  category: AssetCategoryChoice;
}

/** Only what changed; `value` is the new signed value of today. */
export interface AssetEditRequest {
  updates?: Pick<
    AssetUpdate,
    'name' | 'separatedFromBudget' | 'holdingAccountId'
  >;
  category?: AssetCategoryChoice;
  value?: number;
}

/**
 * « Mon patrimoine » state. Every figure is read from the API response; the
 * store only sorts assets into active and archived.
 */
@Service({ autoProvided: false })
export class NetWorthStore {
  readonly #api = inject(AssetApi);
  readonly #cache = inject(MoneyCache);
  readonly #transactionApi = inject(TransactionApi);
  readonly #settings = inject(UserSettingsStore);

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

  readonly #isSaving = signal(false);
  /** True while a write is in flight; a second one is not written meanwhile. */
  readonly isSaving = this.#isSaving.asReadonly();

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
  async saveAsset(
    id: string,
    { updates, category, value }: AssetEditRequest,
  ): Promise<void> {
    await this.#run(async () => {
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
    // The server clears the default account when it is set apart (CA6).
    if (updates?.separatedFromBudget) this.#settings.reload();
  }

  setArchived(id: string, archived: boolean): Promise<void> {
    return this.#runThenReloadSettings(() =>
      firstValueFrom(this.#api.update$(id, { archived })),
    );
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
    return this.#runThenReloadSettings(() =>
      firstValueFrom(this.#api.delete$(id)),
    );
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
    this.#isSaving.set(true);
    try {
      await run();
    } finally {
      // Also when refused: the category may be created before its asset fails.
      this.#cache.written();
      this.#isSaving.set(false);
    }
  }

  /** The server clears the default account when it goes away (CA35): read it again, refused or not. */
  async #runThenReloadSettings(run: () => Promise<unknown>): Promise<void> {
    try {
      await this.#run(run);
    } finally {
      this.#settings.reload();
    }
  }

  #resolveCategory(choice: AssetCategoryChoice): Promise<string> {
    return resolveAssetCategory(this.#api, this.categories(), choice);
  }
}

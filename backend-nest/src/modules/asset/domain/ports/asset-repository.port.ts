import type { AssetTransferCreate, AssetTransferUpdate } from 'pulpe-shared';
import type {
  Asset,
  AssetCategory,
  AssetCreateInput,
  AssetMovements,
  AssetSnapshot,
  AssetSnapshotInput,
  AssetTransfer,
  AssetUpdatePatch,
  AssetWithValue,
  MonthMovements,
  MovementBudget,
} from '../asset.entity';

export const ASSET_REPOSITORY = Symbol('ASSET_REPOSITORY');

/**
 * Persistence port for assets, their categories and their dated snapshots.
 * The repository owns the encryption boundary: snapshot values are plain
 * numbers on both sides of it.
 */
export interface AssetRepositoryPort {
  findAllCategories(): Promise<AssetCategory[]>;
  insertCategory(name: string): Promise<AssetCategory>;
  updateCategory(id: string, name: string): Promise<AssetCategory>;
  /** Throws ASSET_CATEGORY_NOT_EMPTY while the category still holds an asset. */
  deleteCategory(id: string): Promise<void>;

  /** Every asset, archived ones included, without any amount. */
  findAll(): Promise<Asset[]>;
  /** Every asset with its latest snapshot decrypted. */
  findAllWithLatestValue(): Promise<AssetWithValue[]>;
  /**
   * What can move an asset strictly after `since`, amounts decrypted: every
   * asset, or only `assetId` when given.
   */
  findMovementsSince(since: string, assetId?: string): Promise<AssetMovements>;
  /**
   * What the budget of `month`/`year` plans or holds for an asset, checked or
   * not, amounts decrypted, uncached: its prévisions linked by `account_id` or
   * `asset_id` with all their movements, and its free movements. Empty without
   * a budget that month.
   */
  findMonthMovements(
    assetId: string,
    month: number,
    year: number,
  ): Promise<MonthMovements>;
  /**
   * The budget of each movement that follows the asset's side: its prévisions
   * and its free movements, every month, no amount read. A real attached to a
   * prévision and a template line are not listed.
   */
  findMovementBudgets(assetId: string): Promise<MovementBudget[]>;
  /** Every entry of an asset, oldest first, decrypted; the last is its latest. */
  findSnapshots(assetId: string): Promise<AssetSnapshot[]>;
  /**
   * Writes the asset and its first snapshot together, and with `funding` its
   * creation line at the same instant, or its Dépense in `funding.budgetId`.
   */
  insertAsset(input: AssetCreateInput): Promise<Asset>;
  /** The caller's budget of that month, `null` without one. */
  findBudgetId(month: number, year: number): Promise<string | null>;
  update(id: string, patch: AssetUpdatePatch): Promise<Asset>;
  /** Also removes the transfers left with no account at all. */
  delete(id: string): Promise<void>;

  /**
   * Transfers, amounts decrypted: noted at or after `since`, or touching
   * `assetId`, every one of them.
   */
  findTransfers(filter: {
    since?: string;
    assetId?: string;
  }): Promise<AssetTransfer[]>;
  /** `null` when unknown or another user's. */
  findTransfer(id: string): Promise<AssetTransfer | null>;
  /** Without `transferredAt`, the database's now. */
  insertTransfer(input: AssetTransferCreate): Promise<AssetTransfer>;
  /** `transferredAt: null` is now; a missing key keeps the stored value. */
  updateTransfer(
    id: string,
    patch: AssetTransferUpdate,
  ): Promise<AssetTransfer>;
  deleteTransfer(id: string): Promise<void>;
  /** Writes every snapshot with one `recorded_at` and returns it. */
  insertSnapshots(items: AssetSnapshotInput[]): Promise<string>;
}

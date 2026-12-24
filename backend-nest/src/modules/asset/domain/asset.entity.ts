import type {
  AssetCategoryRecord,
  AssetCreate,
  AssetHistory,
  AssetRecord,
  AssetSnapshotsCreate,
  AssetUpdate,
  NetWorth as NetWorthApi,
  TransactionKind,
} from 'pulpe-shared';
import type { Tables } from '../../../types/database.types';

// The value rules and the movements they read live in `pulpe-shared`, where
// the effect of a movement reads them too.
export type {
  AssetHistoryEntry,
  AssetMovements,
  AssetTransfer,
  CheckedReal,
  FreeMovement,
  MovementLine,
} from 'pulpe-shared';

export type AssetRow = Tables<'asset'>;
export type AssetCategoryRow = Tables<'asset_category'>;

export type AssetCategory = AssetCategoryRecord;

/** An asset or a debt (`direction: 'owe'`), without any amount: the `AssetRecord` of the API, whose own `Asset` is the valued one. */
export type Asset = AssetRecord;

/**
 * An asset with its last entry: the latest snapshot, decrypted, in the asset's
 * own currency. A snapshot is a value typed by the user (edit or
 * reconciliation), never a checked movement.
 */
export interface AssetWithValue extends Asset {
  recordedValue: number;
  latestRecordedAt: string;
}

/** A movement of a prévision, checked or not. */
export interface MonthReal {
  amount: number;
  checkedAt: string | null;
}

/**
 * A prévision of the current budget linked to an asset (`accountId` or
 * `assetId`), checked or not, with all its movements. Amounts in the budget
 * currency.
 */
export interface MonthLine {
  kind: TransactionKind;
  amount: number;
  checkedAt: string | null;
  accountId: string | null;
  assetId: string | null;
  reals: MonthReal[];
}

/** A movement of the current budget outside any prévision, checked or not. */
export interface MonthFreeMovement {
  kind: TransactionKind;
  amount: number;
  accountId: string | null;
  assetId?: string | null;
  checkedAt: string | null;
}

/** What the current budget plans or holds for one asset. */
export interface MonthMovements {
  lines: MonthLine[];
  freeMovements: MonthFreeMovement[];
}

/** A budget that holds one movement of an asset, one row per movement. */
export interface MovementBudget {
  budgetId: string;
  month: number;
  year: number;
}

/** A value typed by the user (edit or reconciliation), in the asset's currency. */
export interface AssetSnapshot {
  id: string;
  value: number;
  recordedAt: string;
}

export type AssetCreateInput = Omit<
  AssetCreate,
  'fundedFromAssetId' | 'fundedFromBudget'
> & {
  /**
   * The budget account the money comes from: the first snapshot is then 0.
   * With `budgetId`, a checked Dépense of that budget replaces the creation
   * line (« Cet argent compte-t-il déjà dans ton budget ? » answered yes).
   */
  funding?: { fromAssetId: string; budgetId?: string };
};

/** `undefined` means "do not touch"; `archivedAt: null` unarchives. */
export type AssetUpdatePatch = Omit<AssetUpdate, 'archived'> & {
  archivedAt?: string | null;
};

export type AssetSnapshotInput = AssetSnapshotsCreate['items'][number];

/**
 * Asset with its up-to-date `value` (last entry plus what was checked since,
 * own currency) and that value in base currency at today's rate, `null`
 * without a rate.
 */
export interface NetWorthAsset extends AssetWithValue {
  value: number;
  convertedValue: number | null;
}

export type NetWorth = Omit<NetWorthApi, 'assets'> & {
  assets: NetWorthAsset[];
};

/** The asset as `GET /v1/assets` values it, and one page of its history. */
export type AssetHistoryPage = Omit<AssetHistory, 'asset'> & {
  asset: NetWorthAsset;
};

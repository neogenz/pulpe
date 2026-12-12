import type {
  AssetDirection,
  AssetHistoryTransfer,
  NetWorthTotals,
  SupportedCurrency,
  TransactionKind,
} from 'pulpe-shared';
import type { Database } from '../../../types/database.types';

// The value rules and the movements they read live in `pulpe-shared`, where
// the effect of a movement reads them too.
export type {
  AssetMovements,
  AssetTransfer,
  CheckedReal,
  FreeMovement,
  MovementLine,
} from 'pulpe-shared';

export type AssetRow = Database['public']['Tables']['asset']['Row'];
export type AssetCategoryRow =
  Database['public']['Tables']['asset_category']['Row'];

export interface AssetCategory {
  id: string;
  name: string;
}

/** An asset or a debt (`direction: 'owe'`), without any amount. */
export interface Asset {
  id: string;
  categoryId: string;
  name: string;
  currency: SupportedCurrency;
  direction: AssetDirection;
  inPulpe: boolean;
  archivedAt: string | null;
  /** Its movements move only its own value, never a budget total (PUL-388). */
  separatedFromBudget: boolean;
  /** « Son argent est sur » (PUL-391): the budget account holding its money. */
  holdingAccountId?: string | null;
}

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

/** The value of an asset once the current budget is all checked, own currency. */
export interface MonthEndProjection {
  month: number;
  year: number;
  value: number;
}

/** A value typed by the user (edit or reconciliation), in the asset's currency. */
export interface AssetSnapshot {
  id: string;
  value: number;
  recordedAt: string;
}

/**
 * One line of an asset's history, in its own currency. A movement is a
 * prévision or a free movement over one period between two entries, dated by
 * its last check in that period; `effect` is what it retained on the value
 * (`null` without a rate). `supersededAt` is the entry that closes the period,
 * `null` while the movement still counts in the value. A transfer is a
 * movement carrying `transfer`.
 */
export type AssetHistoryEntry =
  | { type: 'snapshot'; id: string; at: string; value: number }
  | {
      type: 'movement';
      id: string;
      at: string;
      name: string;
      effect: number | null;
      supersededAt: string | null;
      transfer?: AssetHistoryTransfer;
    };

export interface AssetCreateInput {
  name: string;
  categoryId: string;
  currency: SupportedCurrency;
  direction: AssetDirection;
  inPulpe: boolean;
  separatedFromBudget: boolean;
  /** First snapshot; the creation line's amount when funded (CA11). */
  value: number;
  /** « Son argent est sur » (PUL-391). */
  holdingAccountId?: string;
  /**
   * The budget account the money comes from: the first snapshot is then 0.
   * With `budgetId`, a checked Dépense of that budget replaces the creation
   * line (« Cet argent compte-t-il déjà dans ton budget ? » answered yes).
   */
  funding?: { fromAssetId: string; budgetId?: string };
}

/** `undefined` means "do not touch"; `archivedAt: null` unarchives. */
export interface AssetUpdatePatch {
  name?: string;
  categoryId?: string;
  inPulpe?: boolean;
  separatedFromBudget?: boolean;
  /** `null` clears the link. */
  holdingAccountId?: string | null;
  archivedAt?: string | null;
}

export interface AssetSnapshotInput {
  assetId: string;
  value: number;
}

/** Category with its total in base currency, computed by the net-worth formula. */
export interface NetWorthCategory extends AssetCategory {
  total: number;
}

/**
 * Asset with its up-to-date `value` (last entry plus what was checked since,
 * own currency) and that value in base currency at today's rate, `null`
 * without a rate.
 */
export interface NetWorthAsset extends AssetWithValue {
  value: number;
  convertedValue: number | null;
}

export interface NetWorth {
  totals: NetWorthTotals;
  categories: NetWorthCategory[];
  assets: NetWorthAsset[];
  /** Today's rate per foreign currency, as given to the formula. */
  rates: Partial<Record<SupportedCurrency, number>>;
}

/** The asset as `GET /v1/assets` values it, and one page of its history. */
export interface AssetHistoryPage {
  asset: NetWorthAsset;
  /** `null` when nothing is left to come this month. */
  monthEndProjection: MonthEndProjection | null;
  entries: AssetHistoryEntry[];
  nextCursor: string | null;
}

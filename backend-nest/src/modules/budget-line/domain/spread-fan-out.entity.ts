import type { SupportedCurrency } from 'pulpe-shared';
import type { Budget } from '@modules/budget/domain/budget.entity';
import type { BudgetLine } from './budget-line.entity';

/**
 * One concrete monthly tranche of a spread fan-out. Amounts are PLAIN numbers
 * (the repository owns the encryption boundary). `originalAmount` is present
 * only when the source carries frozen FX metadata.
 */
export interface SpreadTranche {
  year: number;
  month: number;
  amount: number;
  originalAmount?: number | null;
}

/**
 * Inputs for the reusable fan-out: a name/kind, the concrete tranches, and the
 * frozen FX metadata (all-or-nothing — either none, target-only, or the full
 * quadruplet, mirroring `fx_metadata_coherent`). Mode-agnostic: callers supply
 * concrete tranches (the additive flow builds them from the per-month intent;
 * the spread-from flows split a total); the fan-out only inserts them.
 */
export interface SpreadFanOutInput {
  name: string;
  kind: BudgetLine['kind'];
  savingsGoalId?: string | null;
  assetId?: string | null;
  accountId?: string | null;
  tranches: SpreadTranche[];
  originalCurrency?: SupportedCurrency | null;
  targetCurrency?: SupportedCurrency | null;
  exchangeRate?: number | null;
  /**
   * PUL-17 idempotency key (additive create flow only). When the client supplies
   * it, it becomes the `spread_group_id` AND opts this fan-out into REPLAY: a
   * retry with the same key returns the existing group instead of duplicating it.
   * Absent → the server generates a fresh key (no replay). The total-preserving
   * spread-from flows never set it: they are already retry-safe via source
   * consumption (the source DELETE serializes concurrent calls).
   */
  spreadGroupId?: string;
}

export interface SpreadFanOutResult {
  spreadGroupId: string;
  lines: BudgetLine[];
  createdBudgets: Budget[];
  /** Periods with no budget and no default template (caller decides tolerance). */
  skippedMonths: { month: number; year: number }[];
}

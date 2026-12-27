import { periodIndex, type BudgetPeriod } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { buildSpreadTranchesFromTotal } from './spread-additive.formulas';
import type { SpreadTranche } from './spread-fan-out.entity';

export interface SpreadSource {
  /** Source's own period — must be the earliest target (M0), never rewritten before. */
  month: number;
  year: number;
  /** Decrypted total to redistribute (Σ tranches === total). */
  amount: number;
  /** Frozen FX original total, split the same way when FX is present. */
  originalAmount?: number | null;
}

/**
 * Total-preserving redistribution (PUL-17 v1.1): splits the source total over
 * the requested months so Σ === T to the cent, remainder on the earliest ones.
 * The first month must be the source's own (M0): forward-only, a closed month is
 * never rewritten. The request schemas guarantee unique months, at least two.
 *
 * Pure — no I/O. The caller owns provisioning, fan-out and source deletion.
 */
export function buildSpreadTranchesFromSource(
  source: SpreadSource,
  periods: BudgetPeriod[],
): SpreadTranche[] {
  const sortedPeriods = [...periods].sort(
    (a, b) => periodIndex(a) - periodIndex(b),
  );
  const firstIndex = periodIndex(sortedPeriods[0]);

  if (firstIndex < periodIndex(source)) {
    throw new BusinessException(
      ERROR_DEFINITIONS.BUDGET_LINE_VALIDATION_FAILED,
      {
        reason: `cannot smooth into a month before the source month ${source.month}/${source.year}`,
      },
    );
  }

  if (firstIndex > periodIndex(source)) {
    throw new BusinessException(
      ERROR_DEFINITIONS.BUDGET_LINE_VALIDATION_FAILED,
      {
        reason: `the smoothing window must include the source month ${source.month}/${source.year}`,
      },
    );
  }

  return buildSpreadTranchesFromTotal(
    source.amount,
    sortedPeriods,
    source.originalAmount,
  );
}

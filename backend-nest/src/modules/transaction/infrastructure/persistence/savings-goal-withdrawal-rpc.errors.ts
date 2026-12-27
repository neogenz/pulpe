import type { PostgrestError } from '@supabase/supabase-js';
import type { BusinessException } from '@common/exceptions/business.exception';
import { queryFailed } from '@common/exceptions/query-failed';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { isRetryableTransactionConflict } from '@common/utils/postgres-conflict';

/**
 * The write would break the shape a withdrawal must keep for its whole life:
 * an income pointing at the goal it was created against, either free or
 * allocated to the one forecast that announced it — and never moved afterwards.
 */
const INVALID_SHAPE =
  ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID;

// Exact messages the withdrawal RPCs and the source-link trigger RAISE (P0001),
// mirrored verbatim from migrations 20260802120000_add_savings_goal_withdrawals
// and 20260805120000_add_planned_savings_goal_withdrawals, and pinned by their
// SQL tests.
const BALANCE_CHANGED = 'Savings goal balance changed';
const RAISED: Record<string, ErrorDefinition> = {
  'Savings goal access denied': ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
  'Savings goal withdrawal not found': ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
  'Budget access denied': ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
  'Tag access denied': ERROR_DEFINITIONS.TAG_NOT_FOUND,
  'Savings goal withdrawal must be an income': INVALID_SHAPE,
  'Savings goal withdrawal allocation is immutable': INVALID_SHAPE,
  'Savings goal withdrawal must realize its own forecast': INVALID_SHAPE,
  'Savings goal withdrawal source changed': INVALID_SHAPE,
};

interface WithdrawalRpcFailure {
  error: PostgrestError | null;
  operation: string;
  /** Raised when the message matches nothing known — the RPC failed for a reason of its own. */
  fallbackErrorDef: ErrorDefinition;
  transactionId?: string;
}

/**
 * Maps a withdrawal RPC failure to the status it deserves.
 *
 * A retryable class-40 abort (deadlock, serialization) becomes the same
 * conflict as a stale revision on purpose: both mean "nothing was written,
 * read again", and that is exactly the one case the withdrawal policy retries.
 */
export function mapWithdrawalRpcError({
  error,
  operation,
  fallbackErrorDef,
  transactionId,
}: WithdrawalRpcFailure): BusinessException {
  const message = error?.message ?? '';
  const refuse = (
    definition: ErrorDefinition,
    details?: Record<string, unknown>,
  ) =>
    queryFailed(
      definition,
      error,
      { operation, entityId: transactionId },
      details,
    );

  if (
    message.includes(BALANCE_CHANGED) ||
    isRetryableTransactionConflict(error)
  ) {
    return refuse(ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_CONFLICT);
  }

  const reason = Object.keys(RAISED).find((text) => message.includes(text));
  if (!reason) {
    return refuse(
      fallbackErrorDef,
      transactionId ? { id: transactionId } : undefined,
    );
  }

  const definition = RAISED[reason];
  if (definition === INVALID_SHAPE) return refuse(definition, { reason });
  return refuse(
    definition,
    definition === ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND
      ? { id: transactionId }
      : undefined,
  );
}

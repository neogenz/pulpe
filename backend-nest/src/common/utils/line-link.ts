import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  queryFailed,
  type LoggingContext,
} from '@common/exceptions/query-failed';
import { throwIfAssetLinkRefused } from './asset-link';
import {
  isSavingsGoalLinkDenied,
  isSavingsGoalLinkOutsideHorizon,
} from './savings-goal-link';

/**
 * Called by every write of a budget or template line: the database refusing its
 * account, asset or savings goal is a 4xx, not a server fault. Anything else
 * falls through to the caller.
 */
export function throwIfLineLinkRefused(
  error: unknown,
  loggingContext: LoggingContext,
): void {
  throwIfAssetLinkRefused(error, loggingContext);
  const definition = isSavingsGoalLinkDenied(error)
    ? ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND
    : isSavingsGoalLinkOutsideHorizon(error)
      ? ERROR_DEFINITIONS.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON
      : undefined;
  if (definition) {
    throw queryFailed(definition, error, loggingContext);
  }
}

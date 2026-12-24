import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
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
  loggingContext: Record<string, unknown>,
): void {
  throwIfAssetLinkRefused(error, loggingContext);
  const definition = isSavingsGoalLinkDenied(error)
    ? ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND
    : isSavingsGoalLinkOutsideHorizon(error)
      ? ERROR_DEFINITIONS.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON
      : undefined;
  if (definition) {
    throw new BusinessException(definition, undefined, loggingContext, {
      cause: error,
    });
  }
}

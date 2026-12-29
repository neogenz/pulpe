import type { TransactionKind } from 'pulpe-shared';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import {
  queryFailed,
  type LoggingContext,
} from '@common/exceptions/query-failed';
import { assetIdPatchForKind, throwIfAssetLinkRefused } from './asset-link';
import { throwIfRetryableConflict } from './postgres-conflict';
import { definedOnly } from './row-encoders';
import {
  isSavingsGoalLinkDenied,
  isSavingsGoalLinkOutsideHorizon,
  savingsGoalIdPatchForKind,
} from './savings-goal-link';

interface LinkFields {
  kind?: TransactionKind;
  savingsGoalId?: string | null;
  assetId?: string | null;
}

/**
 * The goal and the asset of a patched line, to spread over what the client sent:
 * a kind change clears the link it no longer allows, an absent key keeps it.
 */
export function linkPatchForKind(
  patch: LinkFields,
  currentKind: TransactionKind | undefined,
): Pick<LinkFields, 'savingsGoalId' | 'assetId'> {
  return definedOnly({
    savingsGoalId: savingsGoalIdPatchForKind(
      patch.kind ??
        (patch.savingsGoalId === undefined ? undefined : currentKind),
      patch.savingsGoalId,
    ),
    assetId: assetIdPatchForKind(patch.kind, currentKind, patch.assetId),
  });
}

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

/**
 * Every refusal of a line write the client can act on: a concurrent write, an id
 * already taken (only when `duplicate` says how to answer it), a refused link.
 */
export function throwIfLineWriteRefused(
  error: unknown,
  resource: string,
  loggingContext: LoggingContext,
  duplicate?: { definition: ErrorDefinition; id: string | undefined },
): void {
  throwIfRetryableConflict(error, resource, loggingContext);
  if (duplicate && (error as { code?: string } | null)?.code === '23505') {
    throw queryFailed(duplicate.definition, error, loggingContext, {
      id: duplicate.id,
    });
  }
  throwIfLineLinkRefused(error, loggingContext);
}

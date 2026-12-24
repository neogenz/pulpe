import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { queryFailed } from '@common/exceptions/query-failed';
import { throwIfLineLinkRefused } from '@common/utils/line-link';
import { throwIfRetryableConflict } from '@common/utils/postgres-conflict';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';

interface ReplaceTagLinksParams {
  entityId: string;
  operation: string;
  fallbackErrorDef: ErrorDefinition;
}

interface AtomicTaggedUpdateParams extends ReplaceTagLinksParams {
  /** Named to the client when a concurrent write wins. */
  resource: string;
  parentNotFoundMessage: string;
  notFoundErrorDef: ErrorDefinition;
  duplicateErrorDef?: ErrorDefinition;
}

interface TagRpcError {
  code?: string;
  message?: string;
}

type TagJunctionConfig =
  | {
      junctionTable: 'transaction_tag';
      fkColumn: 'transaction_id';
    }
  | {
      junctionTable: 'budget_line_tag';
      fkColumn: 'budget_line_id';
    };

/** The tag does not exist, or belongs to someone else. */
const isTagRefused = (error: TagRpcError): boolean =>
  error.code === '23503' || error.code === '42501';

export async function replaceTagLinks(
  rpc: PromiseLike<{ error: TagRpcError | null }>,
  { entityId, operation, fallbackErrorDef }: ReplaceTagLinksParams,
): Promise<void> {
  const { error } = await rpc;

  if (!error) return;
  const context = { operation, entityId };
  throw isTagRefused(error)
    ? queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, context)
    : queryFailed(fallbackErrorDef, error, context, { id: entityId });
}

export async function updateTaggedEntity<Row>(
  rpc: PromiseLike<{ data: Row | null; error: TagRpcError | null }>,
  params: AtomicTaggedUpdateParams,
): Promise<Row> {
  const { data, error } = await rpc;

  if (!error && data) return data;

  const context = { operation: params.operation, entityId: params.entityId };
  const details = { id: params.entityId };
  const isParentNotFound =
    !error ||
    error.code === 'PGRST116' ||
    (error.code === 'P0001' &&
      error.message?.includes(params.parentNotFoundMessage));

  if (isParentNotFound) {
    throw queryFailed(params.notFoundErrorDef, error, context, details);
  }
  if (isTagRefused(error)) {
    throw queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, context);
  }
  if (error.code === '23505' && params.duplicateErrorDef) {
    throw queryFailed(params.duplicateErrorDef, error, context, details);
  }
  throwIfLineLinkRefused(error, context);
  // The RPC locks its row before updating it, and the savings-goal revision
  // triggers then take the goal row — the opposite order from the goal RPCs,
  // which lock the goal first. The loser is rolled back whole, so it replays.
  throwIfRetryableConflict(error, params.resource, context);
  throw queryFailed(params.fallbackErrorDef, error, context, details);
}

export async function fetchTagIds(
  supabase: AuthenticatedSupabaseClient,
  config: TagJunctionConfig,
  entityId: string,
  operation: string,
  fallbackErrorDef: ErrorDefinition,
): Promise<string[]> {
  const { data, error } = await supabase
    .from(config.junctionTable)
    .select('tag_id')
    .eq(config.fkColumn, entityId);

  if (error) {
    throw queryFailed(fallbackErrorDef, error, { operation, entityId });
  }

  return ((data ?? []) as { tag_id: string }[]).map((link) => link.tag_id);
}

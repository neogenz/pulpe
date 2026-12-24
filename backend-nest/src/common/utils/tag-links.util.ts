import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { throwIfLineLinkRefused } from '@common/utils/line-link';
import { isRetryableTransactionConflict } from '@common/utils/postgres-conflict';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';

interface ReplaceTagLinksParams {
  entityId: string;
  operation: string;
  entityType: string;
  userId: string;
  fallbackErrorDef: ErrorDefinition;
}

interface AtomicTaggedUpdateParams {
  entityId: string;
  operation: string;
  entityType: string;
  parentNotFoundMessage: string;
  notFoundErrorDef: ErrorDefinition;
  fallbackErrorDef: ErrorDefinition;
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

export async function replaceTagLinks(
  rpc: PromiseLike<{ error: TagRpcError | null }>,
  params: ReplaceTagLinksParams,
): Promise<void> {
  const { error } = await rpc;

  if (!error) return;

  const loggingContext = {
    operation: params.operation,
    entityId: params.entityId,
    entityType: params.entityType,
    userId: params.userId,
    supabaseError: error,
  };
  if (error.code === '23503' || error.code === '42501') {
    throw new BusinessException(
      ERROR_DEFINITIONS.TAG_NOT_FOUND,
      undefined,
      loggingContext,
      { cause: error },
    );
  }

  throw new BusinessException(
    params.fallbackErrorDef,
    { id: params.entityId },
    loggingContext,
    { cause: error },
  );
}

function throwTaggedBusinessError(
  errorDef: ErrorDefinition,
  details: Record<string, unknown> | undefined,
  params: AtomicTaggedUpdateParams,
  error: TagRpcError | null,
): never {
  throw new BusinessException(
    errorDef,
    details,
    {
      operation: params.operation,
      entityId: params.entityId,
      entityType: params.entityType,
      supabaseError: error,
    },
    { cause: error ?? undefined },
  );
}

function throwAtomicTaggedUpdateError(
  params: AtomicTaggedUpdateParams,
  error: TagRpcError | null,
): never {
  const details = { id: params.entityId };
  const isParentNotFound =
    !error ||
    error.code === 'PGRST116' ||
    (error.code === 'P0001' &&
      error.message?.includes(params.parentNotFoundMessage));

  if (isParentNotFound) {
    throwTaggedBusinessError(params.notFoundErrorDef, details, params, error);
  }
  if (error.code === '23503' || error.code === '42501') {
    throwTaggedBusinessError(
      ERROR_DEFINITIONS.TAG_NOT_FOUND,
      undefined,
      params,
      error,
    );
  }
  if (error.code === '23505' && params.duplicateErrorDef) {
    throwTaggedBusinessError(params.duplicateErrorDef, details, params, error);
  }
  throwIfLineLinkRefused(error, {
    operation: params.operation,
    entityId: params.entityId,
    entityType: params.entityType,
    supabaseError: error,
  });
  // The RPC locks its row before updating it, and the savings-goal revision
  // triggers then take the goal row — the opposite order from the goal RPCs,
  // which lock the goal first. The loser is rolled back whole, so it replays.
  if (isRetryableTransactionConflict(error)) {
    throwTaggedBusinessError(
      ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
      { resource: params.entityType },
      params,
      error,
    );
  }
  throwTaggedBusinessError(params.fallbackErrorDef, details, params, error);
}

export async function updateTaggedEntity<Row>(
  rpc: PromiseLike<{ data: Row | null; error: TagRpcError | null }>,
  params: AtomicTaggedUpdateParams,
): Promise<Row> {
  const { data, error } = await rpc;

  if (!error && data) return data;
  throwAtomicTaggedUpdateError(params, error);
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
    throw new BusinessException(
      fallbackErrorDef,
      undefined,
      {
        operation,
        entityId,
        entityType: config.junctionTable,
        supabaseError: error,
      },
      { cause: error },
    );
  }

  return ((data ?? []) as { tag_id: string }[]).map((link) => link.tag_id);
}

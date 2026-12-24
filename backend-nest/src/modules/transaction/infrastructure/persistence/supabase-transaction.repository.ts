import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import type { PostgrestError } from '@supabase/supabase-js';
import { BusinessException } from '@common/exceptions/business.exception';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import { queryFailed } from '@common/exceptions/query-failed';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { fxOrNull } from '@common/utils/currency-metadata.mapper';
import { definedOnly, encryptMoneyColumns } from '@common/utils/row-encoders';
import {
  toTransaction,
  toTransactionWithoutTags,
} from '@common/utils/row-decoders';
import { throwIfRetryableConflict } from '@common/utils/postgres-conflict';
import { throwIfAssetLinkRefused } from '@common/utils/asset-link';
import {
  fetchTagIds,
  replaceTagLinks as replaceTagLinksWithRpc,
  updateTaggedEntity,
} from '@common/utils/tag-links.util';
import type { TransactionKind, TransactionRecurrence } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type {
  Transaction,
  TransactionCreateInput,
  TransactionUpdatePatch,
  TransactionInsert,
  TransactionRow,
  TransactionUpdate,
  BudgetLineForAllocation,
  SpreadSourceTransaction,
  TransactionMutationContext,
  TransactionSearchCriteria,
  TransactionSearchRow,
} from '../../domain/transaction.entity';
import {
  createSavingsGoalWithdrawalPayloadSchema,
  updateSavingsGoalWithdrawalPayloadSchema,
} from './schemas/rpc-payload.schemas';
import { mapWithdrawalRpcError } from './savings-goal-withdrawal-rpc.errors';

/** Embed junction rows so every read maps to Transaction.tagIds in one query. */
const TRANSACTION_WITH_TAGS_SELECT = '*, transaction_tag(tag_id)';

const SEARCH_LIMIT = 25;
/** What the search reads of a movement and of a prévision alike. */
const SEARCH_COLUMNS =
  'id, name, amount, kind, budget_id, account_id, budget:budget_id (description, month, year)';

type TransactionRowWithTags = TransactionRow & {
  transaction_tag?: { tag_id: string }[];
};

@Injectable()
export class SupabaseTransactionRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
    @InjectPinoLogger(SupabaseTransactionRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  async findById(id: string): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .eq('id', id)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        error,
        { operation: 'getTransaction', entityId: id },
        { id },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(data, dek);
  }

  /**
   * PUL-17 v1.1: decrypted spread SOURCE (a transaction + its budget's
   * month/year M0). RLS scopes to the caller — throws NOT_FOUND for another
   * user's transaction (IDOR guard before any fan-out).
   */
  async findSpreadSource(id: string): Promise<SpreadSourceTransaction> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select('*, monthly_budget!inner(month, year, user_id)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        error,
        { operation: 'findSpreadSource', entityId: id },
        { id },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    const row = data as TransactionRow & {
      monthly_budget: { month: number; year: number; user_id: string };
    };
    return {
      ...toTransactionWithoutTags(
        this.encryption.decryptRowAmountFields(row, dek),
      ),
      userId: row.monthly_budget.user_id,
      month: row.monthly_budget.month,
      year: row.monthly_budget.year,
    };
  }

  /** Whether the caller holds at least one transaction, in any budget (RLS-scoped). */
  async hasAnyTransaction(): Promise<boolean> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: 'hasAnyTransaction',
      });
    }

    return data !== null;
  }

  async insert(input: TransactionCreateInput): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const insertRow = this.toInsertRow(input, encryptionKey);

    const { data: row, error } = await supabase
      .from('transaction')
      .insert(insertRow)
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      const loggingContext = { operation: 'createTransaction' };

      if (error?.code === '23505') {
        throw queryFailed(
          ERROR_DEFINITIONS.TRANSACTION_ALREADY_EXISTS,
          error,
          loggingContext,
          { id: input.id },
        );
      }

      throwIfAssetLinkRefused(error, loggingContext);

      throw queryFailed(
        ERROR_DEFINITIONS.TRANSACTION_CREATE_FAILED,
        error,
        loggingContext,
      );
    }

    if (input.tagIds?.length) {
      try {
        await this.replaceTagLinks(row.id, input.tagIds, 'createTransaction');
      } catch (linkError) {
        // Compensation: keep create atomic from the client's perspective —
        // a transaction without its requested tags must not survive a failed link.
        const { error: cleanupError } = await supabase
          .from('transaction')
          .delete()
          .eq('id', row.id);
        if (cleanupError) {
          this.logger.warn(
            {
              operation: 'createTransaction.compensateTagFailure',
              entityId: row.id,
              err: cleanupError,
            },
            'Failed to delete transaction after tag linking failure',
          );
        }
        throw linkError;
      }
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      ...this.toEntity(row, dek),
      tagIds: input.tagIds ?? [],
    };
  }

  async update(
    id: string,
    patch: TransactionUpdatePatch,
  ): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const updateRow = this.toUpdateRow(patch, encryptionKey);

    if (patch.tagIds !== undefined) {
      const row = await updateTaggedEntity(
        supabase.rpc('update_transaction_with_tags', {
          p_transaction_id: id,
          p_patch: updateRow,
          p_tag_ids: patch.tagIds,
        }),
        {
          entityId: id,
          operation: 'updateTransaction',
          resource: 'transaction',
          parentNotFoundMessage: 'Transaction not found',
          notFoundErrorDef: ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
          fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
        },
      );
      const dek = await this.encryption.getDekFor(user);
      return { ...this.toEntity(row, dek), tagIds: patch.tagIds };
    }

    const query = Object.keys(updateRow).length
      ? supabase
          .from('transaction')
          .update(updateRow)
          .eq('id', id)
          .select(TRANSACTION_WITH_TAGS_SELECT)
          .single()
      : supabase
          .from('transaction')
          .select(TRANSACTION_WITH_TAGS_SELECT)
          .eq('id', id)
          .single();

    const { data: row, error } = await query;

    if (error || !row) {
      const loggingContext = { operation: 'updateTransaction', entityId: id };

      throwIfRetryableConflict(error, 'transaction', loggingContext);
      throwIfAssetLinkRefused(error, loggingContext);

      throw queryFailed(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        error,
        loggingContext,
        { id },
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(row, dek);
  }

  /**
   * Replace-set semantics: the provided tagIds become the transaction's exact
   * tag set. The RPC runs delete + insert in one DB transaction, so a failed
   * insert (deleted or foreign tag id) rolls back the delete and existing
   * links survive. RLS on transaction_tag guards both directions (own
   * transaction, own tag) — a foreign/unknown tag id surfaces as TAG_NOT_FOUND.
   */
  private async replaceTagLinks(
    transactionId: string,
    tagIds: string[],
    operation: string,
  ): Promise<void> {
    const rpc = this.supabaseProvider.client.rpc('replace_transaction_tags', {
      p_transaction_id: transactionId,
      p_tag_ids: tagIds,
    });
    await replaceTagLinksWithRpc(rpc, {
      entityId: transactionId,
      operation,
      fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
    });
  }

  /**
   * Atomic, race-guarded move of an unchecked free transaction to another
   * budget (PUL-22). The guard (`budget_id = :source AND budget_line_id IS NULL
   * AND checked_at IS NULL`) wins exactly once. Shifts `transaction_date` to the
   * pre-computed `shiftedDate`. Never round-trips `amount` (ciphertext kept).
   */
  async postpone(
    id: string,
    sourceBudgetId: string,
    targetBudgetId: string,
    shiftedDate: string,
  ): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const { data: row, error } = await supabase
      .from('transaction')
      .update({
        budget_id: targetBudgetId,
        transaction_date: shiftedDate,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('budget_id', sourceBudgetId)
      .is('budget_line_id', null)
      .is('checked_at', null)
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      throw queryFailed(
        ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
        error,
        { operation: 'postponeTransaction', entityId: id },
        { resource: 'transaction' },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(row, dek);
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase.from('transaction').delete().eq('id', id);

    if (error) {
      const loggingContext = { operation: 'deleteTransaction', entityId: id };

      throwIfRetryableConflict(error, 'transaction', loggingContext);

      throw queryFailed(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        error,
        loggingContext,
        { id },
      );
    }
  }

  async toggleCheck(id: string): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .rpc('toggle_transaction_check', {
        p_transaction_id: id,
      })
      .single();

    if (error || !data) {
      // RPC raises 'Transaction not found or access denied' (SQLSTATE P0001)
      // when the row does not exist or RLS denies access. Map it to 404 instead
      // of the generic 500, so clients can distinguish missing/forbidden from
      // genuine update failures.
      const isNotFoundOrForbidden = error?.message?.includes(
        'Transaction not found or access denied',
      );
      if (isNotFoundOrForbidden) {
        throw queryFailed(
          ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
          error,
          { operation: 'toggleCheck', entityId: id },
          { id },
        );
      }
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED, error, {
        operation: 'toggleCheck',
        entityId: id,
      });
    }

    const tagIds = await fetchTagIds(
      supabase,
      {
        junctionTable: 'transaction_tag',
        fkColumn: 'transaction_id',
      },
      id,
      'toggleCheck',
      ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
    );

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      ...this.toEntity(data, dek),
      tagIds,
    };
  }

  /**
   * Ce que les mutations doivent savoir AVANT d'écrire : le budget à
   * recalculer, le montant courant (le disponible d'une édition vaut
   * `confirmé + ancien montant`) et l'origine d'épargne, qui décide si
   * l'écriture emprunte la RPC atomique ou le chemin ordinaire. `null` quand
   * la transaction n'existe pas ou appartient à un autre compte.
   */
  async findMutationContext(
    id: string,
  ): Promise<TransactionMutationContext | null> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select(
        'budget_id, budget_line_id, account_id, asset_id, kind, amount, source_savings_goal_id, source_savings_goal_name',
      )
      .eq('id', id)
      .single();

    if (error) {
      // PGRST116 = "Searched for a single row but found 0 rows"
      if (error.code === 'PGRST116') return null;
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: 'findTransactionMutationContext',
        entityId: id,
      });
    }

    if (!data) return null;

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      budgetId: data.budget_id,
      budgetLineId: data.budget_line_id,
      accountId: data.account_id,
      assetId: data.asset_id,
      kind: data.kind,
      amount: this.decryptMutationAmount(data, dek, id),
      sourceSavingsGoalId: data.source_savings_goal_id,
      sourceSavingsGoalName: data.source_savings_goal_name,
    };
  }

  /**
   * Un ciphertext illisible dégrade à zéro partout ailleurs en lecture. Sur un
   * RETRAIT, ce zéro arbitrerait une écriture : il rendrait au pot un montant
   * nul et laisserait passer le plus grand retrait possible. L'origine de la
   * transaction décide donc de la tolérance — bruyante quand de l'argent en
   * dépend, indulgente quand la valeur ne sert à personne.
   */
  private decryptMutationAmount(
    row: { amount: string | null; source_savings_goal_id: string | null },
    dek: Buffer,
    id: string,
  ): number {
    if (row.source_savings_goal_id === null) {
      return this.encryption.tryDecryptAmount(row.amount, dek, 0);
    }

    if (row.amount === null) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'findTransactionMutationContext',
          entityId: id,
          violation: 'savings-goal withdrawal without an amount',
        },
      );
    }

    try {
      return this.encryption.decryptAmount(row.amount, dek);
    } catch (cause) {
      // Même refus que la branche au-dessus, autre cause : la couche crypto ne
      // sait rien de la transaction. Sans cette enveloppe, l'incident sort en
      // 500 nu, avec pour seule trace la pile du déchiffrement.
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, cause, {
        operation: 'findTransactionMutationContext',
        entityId: id,
        violation: 'savings-goal withdrawal: amount ciphertext unreadable',
      });
    }
  }

  /**
   * Insère un revenu dont l'argent SORT d'un objectif (PUL-329), via la RPC
   * atomique : le prélèvement, la pose du lien et le figeage du nom courant se
   * font sous le même verrou que la vérification de `expectedRevision`. Une
   * insertion ordinaire ne conviendrait pas — elle laisserait le solde et la
   * transaction diverger le temps d'un aller-retour.
   */
  async insertWithdrawal(
    input: TransactionCreateInput & { sourceSavingsGoalId: string },
    expectedRevision: number,
  ): Promise<Transaction> {
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    // The RPC takes no counterpart account, and its strict payload refuses the key.
    const { asset_id: _assetId, ...insertRow } = this.toInsertRow(
      input,
      encryptionKey,
    );
    const payload = parseRpcPayload(
      createSavingsGoalWithdrawalPayloadSchema,
      insertRow,
      ERROR_DEFINITIONS.TRANSACTION_CREATE_FAILED,
      { operation: 'createSavingsGoalWithdrawal' },
    );

    const { data: row, error } = await this.supabaseProvider.client
      .rpc('create_savings_goal_withdrawal', {
        p_goal_id: input.sourceSavingsGoalId,
        p_expected_revision: expectedRevision,
        p_transaction: payload,
        ...(input.tagIds?.length ? { p_tag_ids: input.tagIds } : {}),
      })
      .single();

    if (error || !row) {
      throw this.withdrawalRpcError(
        error,
        'createSavingsGoalWithdrawal',
        ERROR_DEFINITIONS.TRANSACTION_CREATE_FAILED,
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return { ...this.toEntity(row, dek), tagIds: input.tagIds ?? [] };
  }

  /**
   * Édite un retrait ACTIF. Le patch ne peut pas porter le lien : la RPC le
   * relit elle-même et refuse un changement de source, de type ou une
   * allocation.
   */
  async updateWithdrawal(
    id: string,
    patch: TransactionUpdatePatch,
    expectedRevision: number,
  ): Promise<Transaction> {
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const updateRow = this.toUpdateRow(patch, encryptionKey);
    // `updated_at` belongs to the RPC, which stamps it under the lock. Feeding
    // it through the patch would let a client-side clock decide the ordering
    // the revision guard depends on.
    delete updateRow.updated_at;
    // `kind` non plus : l'invariant a déjà refusé toute valeur autre qu'`income`
    // et la RPC n'écrit pas cette colonne, mais le client l'envoie à chaque
    // édition — le laisser passer ferait échouer le patch strict.
    delete updateRow.kind;
    const payload = parseRpcPayload(
      updateSavingsGoalWithdrawalPayloadSchema,
      updateRow,
      ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
      { operation: 'updateSavingsGoalWithdrawal' },
    );

    const { data: row, error } = await this.supabaseProvider.client
      .rpc('update_savings_goal_withdrawal', {
        p_transaction_id: id,
        p_expected_revision: expectedRevision,
        p_patch: payload,
        ...(patch.tagIds !== undefined ? { p_tag_ids: patch.tagIds } : {}),
      })
      .single();

    if (error || !row) {
      throw this.withdrawalRpcError(
        error,
        'updateSavingsGoalWithdrawal',
        ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
        id,
      );
    }

    const dek = await this.encryption.getDekFor(user);
    const entity = this.toEntity(row, dek);
    return patch.tagIds !== undefined
      ? { ...entity, tagIds: patch.tagIds }
      : {
          ...entity,
          tagIds: await fetchTagIds(
            this.supabaseProvider.client,
            { junctionTable: 'transaction_tag', fkColumn: 'transaction_id' },
            id,
            'updateSavingsGoalWithdrawal',
            ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
          ),
        };
  }

  /** Supprime un retrait ACTIF ; le stock remonte du montant exact. */
  async deleteWithdrawal(id: string, expectedRevision: number): Promise<void> {
    const { error } = await this.supabaseProvider.client.rpc(
      'delete_savings_goal_withdrawal',
      { p_transaction_id: id, p_expected_revision: expectedRevision },
    );

    if (error) {
      throw this.withdrawalRpcError(
        error,
        'deleteSavingsGoalWithdrawal',
        ERROR_DEFINITIONS.TRANSACTION_DELETE_FAILED,
        id,
      );
    }
  }

  private withdrawalRpcError(
    error: PostgrestError | null,
    operation: string,
    fallbackErrorDef: ErrorDefinition,
    transactionId?: string,
  ): BusinessException {
    throwIfAssetLinkRefused(error, { operation, entityId: transactionId });
    return mapWithdrawalRpcError({
      error,
      operation,
      fallbackErrorDef,
      transactionId,
    });
  }

  async fetchBudgetLineForAllocation(
    budgetLineId: string,
  ): Promise<BudgetLineForAllocation | null> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(
        'id, budget_id, kind, source_savings_goal_id, source_savings_goal_name',
      )
      .eq('id', budgetLineId)
      .single();

    // Only a missing row is "not found": a failed read must not refuse as 404.
    if (error) {
      if (error.code === 'PGRST116') return null;
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED, error, {
        operation: 'fetchBudgetLineForAllocation',
        entityId: budgetLineId,
      });
    }
    if (!data) return null;

    return {
      id: data.id,
      budgetId: data.budget_id,
      kind: data.kind,
      sourceSavingsGoalId: data.source_savings_goal_id,
      sourceSavingsGoalName: data.source_savings_goal_name,
    };
  }

  async fetchBudgetIdsByYears(
    userId: string,
    years: number[],
  ): Promise<string[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('monthly_budget')
      .select('id')
      .eq('user_id', userId)
      .in('year', years);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: 'fetchBudgetIdsByYears',
      });
    }

    return data?.map((b) => b.id) ?? [];
  }

  /** The 25 newest movements found by their name or by the name of a tag. */
  async searchTransactions({
    userId,
    searchPattern,
    budgetIds,
    tagIds,
  }: TransactionSearchCriteria): Promise<TransactionSearchRow[]> {
    if (!searchPattern && !tagIds.length) return [];

    const search = (match: {
      searchPattern?: string | null;
      textTagIds?: string[];
    }) =>
      this.#search(
        'transaction',
        'transaction_date',
        `${SEARCH_COLUMNS}, transaction_date, line:budget_line_id (account_id)`,
        { budgetIds, tagIds, ...match },
      );
    const [nameMatches, textTagIds] = await Promise.all([
      search({ searchPattern }),
      searchPattern ? this.queryTagIdsByName(searchPattern, userId) : [],
    ]);
    const tagNameMatches = textTagIds.length
      ? await search({ textTagIds })
      : [];

    const matches = [...nameMatches, ...tagNameMatches];
    const newest = [...new Map(matches.map((row) => [row.id, row])).values()]
      .sort(
        (a, b) =>
          new Date(b.transaction_date!).getTime() -
          new Date(a.transaction_date!).getTime(),
      )
      .slice(0, SEARCH_LIMIT);
    return this.#toSearchRows(newest);
  }

  /** The 25 last created prévisions found by their name. */
  async searchBudgetLines({
    searchPattern,
    budgetIds,
    tagIds,
  }: TransactionSearchCriteria): Promise<TransactionSearchRow[]> {
    if (!searchPattern && !tagIds.length) return [];
    return this.#toSearchRows(
      await this.#search(
        'budget_line',
        'created_at',
        `${SEARCH_COLUMNS}, recurrence`,
        { searchPattern, budgetIds, tagIds },
      ),
    );
  }

  async #search(
    table: 'transaction' | 'budget_line',
    newestBy: 'transaction_date' | 'created_at',
    columns: string,
    {
      searchPattern,
      budgetIds,
      tagIds,
      textTagIds = [],
    }: {
      searchPattern?: string | null;
      budgetIds: string[] | null;
      tagIds: string[];
      textTagIds?: string[];
    },
  ): Promise<RawSearchRow[]> {
    // Aliased: a filter on the bare relation would cut `all_tags` to the
    // matched links, and a result must show all its tags.
    const links = `${table}_tag`;
    const select: string = [
      columns,
      `all_tags:${links}(tag_id)`,
      ...(tagIds.length ? [`selected_tags:${links}!inner(tag_id)`] : []),
      ...(textTagIds.length ? [`text_tags:${links}!inner(tag_id)`] : []),
    ].join(', ');
    let query = this.supabaseProvider.client.from(table).select(select);
    if (tagIds.length) query = query.in('selected_tags.tag_id', tagIds);
    if (textTagIds.length) query = query.in('text_tags.tag_id', textTagIds);
    if (searchPattern) query = query.filter('name', 'imatch', searchPattern);
    if (budgetIds) query = query.in('budget_id', budgetIds);

    const { data, error } = await query
      .order(newestBy, { ascending: false })
      .limit(SEARCH_LIMIT)
      .overrideTypes<RawSearchRow[], { merge: false }>();
    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: `search.${table}`,
      });
    }
    return data ?? [];
  }

  private async queryTagIdsByName(
    searchPattern: string,
    userId: string,
  ): Promise<string[]> {
    const { data, error } = await this.supabaseProvider.client
      .from('tag')
      .select('id')
      .eq('user_id', userId)
      .filter('name', 'imatch', searchPattern);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: 'fetchTransactionTagMatches',
      });
    }

    return data?.map(({ id }) => id) ?? [];
  }

  private toEntity(row: TransactionRowWithTags, dek: Buffer): Transaction {
    return toTransaction(this.encryption.decryptRowAmountFields(row, dek));
  }

  async #toSearchRows(rows: RawSearchRow[]): Promise<TransactionSearchRow[]> {
    if (!rows.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      amount: row.amount
        ? this.encryption.tryDecryptAmount(row.amount, dek, 0)
        : 0,
      kind: row.kind,
      transactionDate: row.transaction_date ?? null,
      recurrence: row.recurrence ?? null,
      budgetId: row.budget_id,
      // An allocated movement follows its forecast's account, as in the month view.
      accountId: row.line ? row.line.account_id : row.account_id,
      budget: row.budget,
      tagIds: (row.all_tags ?? []).map((link) => link.tag_id),
    }));
  }

  private toInsertRow(
    input: TransactionCreateInput,
    dek: Buffer,
  ): TransactionInsert {
    return {
      ...(input.id ? { id: input.id } : {}),
      budget_id: input.budgetId,
      budget_line_id: input.budgetLineId ?? null,
      account_id: input.accountId ?? null,
      asset_id: input.assetId ?? null,
      name: input.name,
      kind: input.kind,
      transaction_date: input.transactionDate,
      checked_at: input.checkedAt ?? null,
      ...encryptMoneyColumns(
        this.encryption,
        { amount: input.amount, ...fxOrNull(input) },
        dek,
      ),
    };
  }

  private toUpdateRow(
    patch: TransactionUpdatePatch,
    dek: Buffer,
  ): TransactionUpdate {
    const row: TransactionUpdate = {
      ...definedOnly({
        name: patch.name,
        account_id: patch.accountId,
        asset_id: patch.assetId,
        kind: patch.kind,
        transaction_date: patch.transactionDate,
      }),
      ...encryptMoneyColumns(this.encryption, patch, dek),
    };
    if (Object.keys(row).length || patch.tagIds !== undefined) {
      row.updated_at = new Date().toISOString();
    }
    return row;
  }
}

interface RawSearchRow {
  id: string;
  name: string;
  amount: string | null;
  kind: TransactionKind;
  budget_id: string;
  account_id: string | null;
  budget: TransactionSearchRow['budget'];
  all_tags?: { tag_id: string }[];
  /** On a movement only. */
  transaction_date?: string;
  line?: { account_id: string | null } | null;
  /** On a prévision only. */
  recurrence?: TransactionRecurrence;
}

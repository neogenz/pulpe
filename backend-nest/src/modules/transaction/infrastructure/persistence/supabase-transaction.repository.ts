import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import type { PostgrestError } from '@supabase/supabase-js';
import { z, ZodError } from 'zod';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/encryption.tokens';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { mapCurrencyNonAmountMetadataToDb } from '@common/utils/currency-metadata.mapper';
import { throwIfRetryableConflict } from '@common/utils/postgres-conflict';
import { throwIfAssetLinkRefused } from '@common/utils/asset-link';
import {
  fetchTagIds,
  replaceTagLinks as replaceTagLinksWithRpc,
  updateTaggedEntity,
} from '@common/utils/tag-links.util';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type {
  TransactionRepositoryPort,
  TransactionSearchCriteria,
} from '../../domain/ports/transaction-repository.port';
import type {
  Transaction,
  TransactionCreateInput,
  TransactionUpdatePatch,
  TransactionInsert,
  TransactionRow,
  TransactionUpdate,
  BudgetLineForAllocation,
  SpreadSourceTransaction,
  TransactionSearchTransactionRow,
  TransactionSearchBudgetLineRow,
  TransactionMutationContext,
} from '../../domain/transaction.entity';
import type { Database } from '../../../../types/database.types';
import {
  createSavingsGoalWithdrawalPayloadSchema,
  updateSavingsGoalWithdrawalPayloadSchema,
} from './schemas/rpc-payload.schemas';
import { mapWithdrawalRpcError } from './savings-goal-withdrawal-rpc.errors';

type TransactionKind = Database['public']['Enums']['transaction_kind'];

/** Embed junction rows so every read maps to Transaction.tagIds in one query. */
const TRANSACTION_WITH_TAGS_SELECT = '*, transaction_tag(tag_id)';

// `all_tags` is a second, unfiltered embed: the `!inner` embed used to filter
// by tag only returns the matched links, and a result must show all its tags.
const SEARCH_TRANSACTION_FIELDS = `
  id,
  name,
  amount,
  kind,
  transaction_date,
  budget_id,
  account_id,
  line:budget_line_id (account_id),
  budget:budget_id (
    description,
    month,
    year
  ),
  all_tags:transaction_tag(tag_id)
`;

type TransactionRowWithTags = TransactionRow & {
  transaction_tag?: { tag_id: string }[];
};

interface TransactionTagSearchOptions {
  userId: string;
  searchPattern?: string | null;
  textTagIds?: string[];
}

@Injectable()
export class SupabaseTransactionRepository implements TransactionRepositoryPort {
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        {
          operation: 'getTransaction',
          entityId: id,
          entityType: 'transaction',
          supabaseError: error,
        },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(data, dek);
  }

  async findSpreadSource(id: string): Promise<SpreadSourceTransaction> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select('*, monthly_budget!inner(month, year, user_id)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        {
          operation: 'findSpreadSource',
          entityId: id,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error ?? undefined },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    const row = data as TransactionRow & {
      monthly_budget: { month: number; year: number; user_id: string };
    };
    const decrypted = this.encryption.decryptRowAmountFields(row, dek);
    return {
      id: decrypted.id,
      budgetId: decrypted.budget_id,
      userId: row.monthly_budget.user_id,
      budgetLineId: decrypted.budget_line_id,
      accountId: decrypted.account_id,
      assetId: decrypted.asset_id,
      month: row.monthly_budget.month,
      year: row.monthly_budget.year,
      name: decrypted.name,
      amount: decrypted.amount,
      originalAmount: decrypted.original_amount,
      originalCurrency:
        decrypted.original_currency as SpreadSourceTransaction['originalCurrency'],
      targetCurrency:
        decrypted.target_currency as SpreadSourceTransaction['targetCurrency'],
      exchangeRate: decrypted.exchange_rate,
      kind: decrypted.kind,
    };
  }

  async hasAnyTransaction(): Promise<boolean> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'hasAnyTransaction',
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return data !== null;
  }

  async findByBudgetId(budgetId: string): Promise<Transaction[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .eq('budget_id', budgetId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'listTransactionsByBudget',
          entityId: budgetId,
          entityType: 'budget',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  async findByBudgetLineId(budgetLineId: string): Promise<Transaction[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('transaction')
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .eq('budget_line_id', budgetLineId)
      .order('transaction_date', { ascending: false });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'listTransactionsByBudgetLine',
          entityId: budgetLineId,
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  async insert(input: TransactionCreateInput): Promise<Transaction> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const insertRow = await this.toInsertRow(input, user);

    const { data: row, error } = await supabase
      .from('transaction')
      .insert(insertRow)
      .select(TRANSACTION_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      const loggingContext = {
        operation: 'createTransaction',
        entityType: 'transaction',
        supabaseError: error,
      };

      if (error?.code === '23505') {
        throw new BusinessException(
          ERROR_DEFINITIONS.TRANSACTION_ALREADY_EXISTS,
          { id: input.id },
          loggingContext,
          { cause: error },
        );
      }

      throwIfAssetLinkRefused(error, loggingContext);

      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_CREATE_FAILED,
        undefined,
        loggingContext,
        { cause: error ?? undefined },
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
    const updateRow = await this.toUpdateRow(patch, user);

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
          entityType: 'transaction',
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
      const loggingContext = {
        operation: 'updateTransaction',
        entityId: id,
        entityType: 'transaction',
        supabaseError: error,
      };

      throwIfRetryableConflict(error, 'transaction', loggingContext);
      throwIfAssetLinkRefused(error, loggingContext);

      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        loggingContext,
        { cause: error ?? undefined },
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
      entityType: 'transaction_tag',
      userId: this.supabaseProvider.user.id,
      fallbackErrorDef: ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
    });
  }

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
      throw new BusinessException(
        ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
        { resource: 'transaction' },
        {
          operation: 'postponeTransaction',
          entityId: id,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error ?? undefined },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(row, dek);
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase.from('transaction').delete().eq('id', id);

    if (error) {
      const loggingContext = {
        operation: 'deleteTransaction',
        entityId: id,
        entityType: 'transaction',
        supabaseError: error,
      };

      throwIfRetryableConflict(error, 'transaction', loggingContext);

      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        loggingContext,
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
        throw new BusinessException(
          ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
          { id },
          {
            operation: 'toggleCheck',
            entityId: id,
            entityType: 'transaction',
          },
          { cause: error },
        );
      }
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
        undefined,
        {
          operation: 'toggleCheck',
          entityId: id,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error ?? undefined },
      );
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'findTransactionMutationContext',
          entityId: id,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error },
      );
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
          entityType: 'transaction',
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'findTransactionMutationContext',
          entityId: id,
          entityType: 'transaction',
          violation: 'savings-goal withdrawal: amount ciphertext unreadable',
        },
        { cause },
      );
    }
  }

  async insertWithdrawal(
    input: TransactionCreateInput & { sourceSavingsGoalId: string },
    expectedRevision: number,
  ): Promise<Transaction> {
    const user = this.supabaseProvider.user;
    const insertRow = await this.toInsertRow(input, user);
    const payload = this.parseWithdrawalPayload(
      createSavingsGoalWithdrawalPayloadSchema,
      {
        ...(insertRow.id ? { id: insertRow.id } : {}),
        budget_id: insertRow.budget_id,
        budget_line_id: insertRow.budget_line_id ?? null,
        account_id: insertRow.account_id ?? null,
        name: insertRow.name,
        amount: insertRow.amount,
        original_amount: insertRow.original_amount ?? null,
        original_currency: insertRow.original_currency ?? null,
        target_currency: insertRow.target_currency ?? null,
        exchange_rate: insertRow.exchange_rate ?? null,
        kind: insertRow.kind,
        transaction_date: insertRow.transaction_date,
        checked_at: insertRow.checked_at ?? null,
      },
      'createSavingsGoalWithdrawal',
      ERROR_DEFINITIONS.TRANSACTION_CREATE_FAILED,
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

  async updateWithdrawal(
    id: string,
    patch: TransactionUpdatePatch,
    expectedRevision: number,
  ): Promise<Transaction> {
    const user = this.supabaseProvider.user;
    const updateRow = await this.toUpdateRow(patch, user);
    // `updated_at` belongs to the RPC, which stamps it under the lock. Feeding
    // it through the patch would let a client-side clock decide the ordering
    // the revision guard depends on.
    delete updateRow.updated_at;
    // `kind` non plus : l'invariant a déjà refusé toute valeur autre qu'`income`
    // et la RPC n'écrit pas cette colonne, mais le client l'envoie à chaque
    // édition — le laisser passer ferait échouer le patch strict.
    delete updateRow.kind;
    const payload = this.parseWithdrawalPayload(
      updateSavingsGoalWithdrawalPayloadSchema,
      updateRow,
      'updateSavingsGoalWithdrawal',
      ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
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

  /**
   * Validates the JSONB the RPC will feed to `jsonb_populate_record`. A schema
   * miss is a programming error, never client input, so it surfaces as the
   * caller's generic failure with the Zod issues in the log context — the
   * ciphertexts themselves never reach the message.
   */
  private parseWithdrawalPayload<T extends z.ZodType>(
    schema: T,
    candidate: unknown,
    operation: string,
    fallbackErrorDef: (typeof ERROR_DEFINITIONS)[keyof typeof ERROR_DEFINITIONS],
  ): z.infer<T> {
    try {
      return schema.parse(candidate) as z.infer<T>;
    } catch (error) {
      throw new BusinessException(
        fallbackErrorDef,
        undefined,
        {
          operation,
          entityType: 'transaction',
          userId: this.supabaseProvider.user.id,
          validationErrors:
            error instanceof ZodError ? error.issues : undefined,
        },
        { cause: error },
      );
    }
  }

  private withdrawalRpcError(
    error: PostgrestError | null,
    operation: string,
    fallbackErrorDef: (typeof ERROR_DEFINITIONS)[keyof typeof ERROR_DEFINITIONS],
    transactionId?: string,
  ): BusinessException {
    throwIfAssetLinkRefused(error, { operation, entityId: transactionId });
    return mapWithdrawalRpcError({
      error,
      operation,
      fallbackErrorDef,
      transactionId,
      userId: this.supabaseProvider.user.id,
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
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchBudgetLineForAllocation',
          entityId: budgetLineId,
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error },
      );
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

  async assertBudgetLineExists(budgetLineId: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select('id')
      .eq('id', budgetLineId)
      .single();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id: budgetLineId },
        {
          operation: 'assertBudgetLineExists',
          entityId: budgetLineId,
          entityType: 'budget_line',
          supabaseError: error,
        },
      );
    }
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchBudgetIdsByYears',
          entityType: 'monthly_budget',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return data?.map((b) => b.id) ?? [];
  }

  async fetchTransactionsByPattern(
    criteria: TransactionSearchCriteria,
  ): Promise<TransactionSearchTransactionRow[]> {
    const matches = await this.queryTransactionMatches(criteria);
    const data = [...new Map(matches.map((row) => [row.id, row])).values()]
      .sort(
        (a, b) =>
          new Date(b.transaction_date).getTime() -
          new Date(a.transaction_date).getTime(),
      )
      .slice(0, 25);

    if (!data.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toSearchTransactionRow(row, dek));
  }

  async fetchBudgetLinesByPattern(
    criteria: TransactionSearchCriteria,
  ): Promise<TransactionSearchBudgetLineRow[]> {
    const data = criteria.tagIds.length
      ? await this.queryBudgetLinesByTagIds(
          criteria.tagIds,
          criteria.budgetIds,
          criteria.searchPattern,
        )
      : criteria.searchPattern
        ? await this.queryBudgetLinesByPattern(
            criteria.searchPattern,
            criteria.budgetIds,
          )
        : [];

    if (!data.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toSearchBudgetLineRow(row, dek));
  }

  private async queryTransactionMatches(
    criteria: TransactionSearchCriteria,
  ): Promise<RawSearchTransactionRow[]> {
    if (!criteria.tagIds.length) {
      return criteria.searchPattern
        ? this.queryTransactionsByText(
            criteria.searchPattern,
            criteria.userId,
            criteria.budgetIds,
          )
        : [];
    }
    if (!criteria.searchPattern) {
      return this.queryTransactionsByTagIds(
        criteria.tagIds,
        criteria.budgetIds,
        { userId: criteria.userId },
      );
    }
    return this.queryTransactionsByTagsAndText(
      criteria.tagIds,
      criteria.searchPattern,
      criteria.userId,
      criteria.budgetIds,
    );
  }

  private async queryTransactionsByTagsAndText(
    tagIds: string[],
    searchPattern: string,
    userId: string,
    budgetIds: string[] | null,
  ): Promise<RawSearchTransactionRow[]> {
    const [nameMatches, textTagIds] = await Promise.all([
      this.queryTransactionsByTagIds(tagIds, budgetIds, {
        userId,
        searchPattern,
      }),
      this.queryTagIdsByName(searchPattern, userId),
    ]);
    if (!textTagIds.length) return nameMatches;

    const tagNameMatches = await this.queryTransactionsByTagIds(
      tagIds,
      budgetIds,
      { userId, textTagIds },
    );
    return [...nameMatches, ...tagNameMatches];
  }

  private async queryTransactionsByText(
    searchPattern: string,
    userId: string,
    budgetIds: string[] | null,
  ): Promise<RawSearchTransactionRow[]> {
    const [nameMatches, matchingTagIds] = await Promise.all([
      this.queryTransactionsByName(searchPattern, budgetIds),
      this.queryTagIdsByName(searchPattern, userId),
    ]);
    const tagMatches = matchingTagIds.length
      ? await this.queryTransactionsByTagIds(matchingTagIds, budgetIds, {
          userId,
        })
      : [];
    return [
      ...new Map(
        [...nameMatches, ...tagMatches].map((row) => [row.id, row]),
      ).values(),
    ];
  }

  private async queryTransactionsByName(
    searchPattern: string,
    budgetIds: string[] | null,
  ): Promise<RawSearchTransactionRow[]> {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('transaction')
      .select(SEARCH_TRANSACTION_FIELDS)
      .filter('name', 'imatch', searchPattern);

    if (budgetIds) {
      query = query.in('budget_id', budgetIds);
    }

    const { data, error } = await query
      .order('transaction_date', { ascending: false })
      .limit(25)
      .overrideTypes<RawSearchTransactionRow[], { merge: false }>();

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchTransactionsByPattern',
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error },
      );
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchTransactionTagMatches',
          userId,
          entityType: 'tag',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return data?.map(({ id }) => id) ?? [];
  }

  private async queryTransactionsByTagIds(
    tagIds: string[],
    budgetIds: string[] | null,
    options: TransactionTagSearchOptions,
  ): Promise<RawSearchTransactionRow[]> {
    const hasTextTagFilter = Boolean(options.textTagIds?.length);
    // Aliased: an unaliased filter path would also narrow `all_tags`.
    const tagRelations = hasTextTagFilter
      ? `
        selected_tags:transaction_tag!inner(tag_id),
        text_tags:transaction_tag!inner(tag_id)
      `
      : 'selected_tags:transaction_tag!inner(tag_id)';
    const select: string = `${SEARCH_TRANSACTION_FIELDS}, ${tagRelations}`;
    let query = this.supabaseProvider.client
      .from('transaction')
      .select(select)
      .in('selected_tags.tag_id', tagIds);
    if (options.textTagIds?.length) {
      query = query.in('text_tags.tag_id', options.textTagIds);
    }
    if (options.searchPattern) {
      query = query.filter('name', 'imatch', options.searchPattern);
    }
    if (budgetIds) {
      query = query.in('budget_id', budgetIds);
    }

    const { data, error } = await query
      .order('transaction_date', { ascending: false })
      .limit(25)
      .overrideTypes<RawSearchTransactionRow[], { merge: false }>();
    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchTransactionsByTagIds',
          userId: options.userId,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return data ?? [];
  }

  private async queryBudgetLinesByPattern(
    searchPattern: string,
    budgetIds: string[] | null,
  ): Promise<RawSearchBudgetLineRow[]> {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('budget_line')
      .select(
        `
        id,
        name,
        amount,
        kind,
        recurrence,
        budget_id,
        account_id,
        budget:budget_id (
          description,
          month,
          year
        ),
        all_tags:budget_line_tag(tag_id)
      `,
      )
      .filter('name', 'imatch', searchPattern);

    if (budgetIds) {
      query = query.in('budget_id', budgetIds);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchBudgetLinesByPattern',
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return (data ?? []) as RawSearchBudgetLineRow[];
  }

  private async queryBudgetLinesByTagIds(
    tagIds: string[],
    budgetIds: string[] | null,
    searchPattern?: string | null,
  ): Promise<RawSearchBudgetLineRow[]> {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('budget_line')
      .select(
        `
        id,
        name,
        amount,
        kind,
        recurrence,
        budget_id,
        account_id,
        budget:budget_id (
          description,
          month,
          year
        ),
        selected_tags:budget_line_tag!inner(tag_id), all_tags:budget_line_tag(tag_id)
      `,
      )
      .in('selected_tags.tag_id', tagIds);
    if (searchPattern) {
      query = query.filter('name', 'imatch', searchPattern);
    }
    if (budgetIds) {
      query = query.in('budget_id', budgetIds);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(25);
    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchBudgetLinesByTagIds',
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return (data ?? []) as RawSearchBudgetLineRow[];
  }

  private toEntity(row: TransactionRowWithTags, dek: Buffer): Transaction {
    const decrypted = this.encryption.decryptRowAmountFields(row, dek);
    return {
      id: decrypted.id,
      budgetId: decrypted.budget_id,
      budgetLineId: decrypted.budget_line_id,
      accountId: decrypted.account_id,
      assetId: decrypted.asset_id,
      name: decrypted.name,
      amount: decrypted.amount,
      originalAmount: decrypted.original_amount,
      originalCurrency: decrypted.original_currency,
      targetCurrency: decrypted.target_currency,
      exchangeRate: decrypted.exchange_rate,
      kind: decrypted.kind,
      sourceSavingsGoalId: decrypted.source_savings_goal_id,
      sourceSavingsGoalName: decrypted.source_savings_goal_name,
      tagIds: (row.transaction_tag ?? []).map((link) => link.tag_id),
      transactionDate: decrypted.transaction_date,
      checkedAt: decrypted.checked_at,
      createdAt: decrypted.created_at,
      updatedAt: decrypted.updated_at,
    };
  }

  private toSearchTransactionRow(
    row: RawSearchTransactionRow,
    dek: Buffer,
  ): TransactionSearchTransactionRow {
    return {
      id: row.id,
      name: row.name,
      amount: row.amount
        ? this.encryption.tryDecryptAmount(row.amount, dek, 0)
        : 0,
      kind: row.kind,
      transactionDate: row.transaction_date,
      budgetId: row.budget_id,
      // An allocated movement follows its forecast's account, as in the month view.
      accountId: row.line ? row.line.account_id : row.account_id,
      budget: row.budget as TransactionSearchTransactionRow['budget'],
      tagIds: (row.all_tags ?? []).map((link) => link.tag_id),
    };
  }

  private toSearchBudgetLineRow(
    row: RawSearchBudgetLineRow,
    dek: Buffer,
  ): TransactionSearchBudgetLineRow {
    return {
      id: row.id,
      name: row.name,
      amount: row.amount
        ? this.encryption.tryDecryptAmount(row.amount, dek, 0)
        : 0,
      kind: row.kind,
      recurrence: row.recurrence,
      budgetId: row.budget_id,
      accountId: row.account_id,
      budget: row.budget as TransactionSearchBudgetLineRow['budget'],
      tagIds: (row.all_tags ?? []).map((link) => link.tag_id),
    };
  }

  private async toInsertRow(
    input: TransactionCreateInput,
    user: AuthenticatedUser,
  ): Promise<TransactionInsert> {
    const { amount: encryptedAmount } = await this.encryption.prepareAmountData(
      input.amount,
      user.id,
      user.clientKey,
    );

    const encryptedOriginalAmount = await this.encryption.encryptOptionalAmount(
      input.originalAmount,
      user.id,
      user.clientKey,
    );

    return {
      ...(input.id ? { id: input.id } : {}),
      budget_id: input.budgetId,
      budget_line_id: input.budgetLineId ?? null,
      account_id: input.accountId ?? null,
      asset_id: input.assetId ?? null,
      name: input.name,
      amount: encryptedAmount,
      original_amount: encryptedOriginalAmount,
      kind: input.kind as TransactionKind,
      transaction_date: input.transactionDate,
      checked_at: input.checkedAt ?? null,
      ...mapCurrencyNonAmountMetadataToDb(
        {
          originalCurrency: input.originalCurrency,
          targetCurrency: input.targetCurrency,
          exchangeRate: input.exchangeRate,
        },
        { userId: user.id },
      ),
    };
  }

  private async toUpdateRow(
    patch: TransactionUpdatePatch,
    user: AuthenticatedUser,
  ): Promise<TransactionUpdate> {
    const updateData: TransactionUpdate = this.buildScalarUpdates(patch);

    if (patch.amount !== undefined) {
      const { amount } = await this.encryption.prepareAmountData(
        patch.amount,
        user.id,
        user.clientKey,
      );
      updateData.amount = amount;
    }

    if (patch.originalAmount !== undefined) {
      updateData.original_amount = await this.encryption.encryptOptionalAmount(
        patch.originalAmount,
        user.id,
        user.clientKey,
      );
    }

    Object.assign(
      updateData,
      mapCurrencyNonAmountMetadataToDb(
        {
          originalCurrency: patch.originalCurrency,
          targetCurrency: patch.targetCurrency,
          exchangeRate: patch.exchangeRate,
        },
        { userId: user.id },
      ),
    );

    if (Object.keys(updateData).length || patch.tagIds !== undefined) {
      updateData.updated_at = new Date().toISOString();
    }
    return updateData;
  }

  private buildScalarUpdates(patch: TransactionUpdatePatch): TransactionUpdate {
    const updateData: TransactionUpdate = {};
    if (patch.name !== undefined) updateData.name = patch.name;
    if (patch.accountId !== undefined) updateData.account_id = patch.accountId;
    if (patch.assetId !== undefined) updateData.asset_id = patch.assetId;
    if (patch.kind !== undefined)
      updateData.kind = patch.kind as TransactionKind;
    if (patch.transactionDate !== undefined)
      updateData.transaction_date = patch.transactionDate;
    if (patch.checkedAt !== undefined) updateData.checked_at = patch.checkedAt;
    return updateData;
  }
}

interface RawSearchTransactionRow {
  id: string;
  name: string;
  amount: string | null;
  kind: string;
  transaction_date: string;
  budget_id: string;
  account_id: string | null;
  line: { account_id: string | null } | null;
  budget: unknown;
  all_tags?: { tag_id: string }[];
}

interface RawSearchBudgetLineRow {
  id: string;
  name: string;
  amount: string | null;
  kind: string;
  recurrence: 'fixed' | 'one_off';
  budget_id: string;
  account_id: string | null;
  budget: unknown;
  all_tags?: { tag_id: string }[];
}

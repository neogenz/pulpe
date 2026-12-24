import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import type { PostgrestError } from '@supabase/supabase-js';
import { BusinessException } from '@common/exceptions/business.exception';
import type { SpreadOccurrence } from 'pulpe-shared';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { fxFromRow, fxOrNull } from '@common/utils/currency-metadata.mapper';
import { definedOnly, encryptMoneyColumns } from '@common/utils/row-encoders';
import { throwIfLineWriteRefused } from '@common/utils/line-link';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import { throwIfRetryableConflict } from '@common/utils/postgres-conflict';
import {
  toBudgetLine,
  toBudgetLineWithoutTags,
  toTemplateLineWithoutTags,
  toTransactionWithoutTags,
} from '@common/utils/row-decoders';
import * as tagLinks from '@common/utils/tag-links.util';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type {
  BudgetLine,
  BudgetLineAccess,
  BudgetLineCreateInput,
  BudgetLineUpdatePatch,
  BudgetLineInsert,
  BudgetLineRow,
  BudgetLineUpdate,
  SavingsWithdrawalDeleteScope,
  SavingsWithdrawalPairInputs,
  SpreadDeleteSource,
  SpreadSourceLine,
} from '../../domain/budget-line.entity';
import type { TemplateLine } from '@modules/budget-template/domain/budget-template.entity';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import {
  createBudgetLineSpreadListSchema,
  SPREAD_GROUP_EXISTS_RPC_MESSAGE,
  SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE,
} from './schemas/rpc-payload.schemas';
import { SpreadGroupAlreadyExistsError } from '../../domain/spread-group-conflict.error';
import { SavingsWithdrawalPairExistsError } from '../../domain/savings-withdrawal-conflict.error';

/** Embed junction rows so every read maps to BudgetLine.tagIds in one query. */
const BUDGET_LINE_WITH_TAGS_SELECT = '*, budget_line_tag(tag_id)';

type BudgetLineRowWithTags = BudgetLineRow & {
  budget_line_tag?: { tag_id: string }[];
};

@Injectable()
export class SupabaseBudgetLineRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
    @InjectPinoLogger(SupabaseBudgetLineRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  async findById(id: string): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('id', id)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        error,
        { operation: 'getBudgetLine', entityId: id },
        { id },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(data, dek);
  }

  async validateAccess(id: string, userId: string): Promise<BudgetLineAccess> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(
        'id, checked_at, source_savings_goal_id, monthly_budget!inner(user_id)',
      )
      .eq('id', id)
      .single();

    const loggingContext = { operation: 'validateAccess', entityId: id };

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        error,
        loggingContext,
        { id },
      );
    }

    const row = data as BudgetLineRow & {
      monthly_budget: { user_id: string };
    };

    if (row.monthly_budget.user_id !== userId) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id },
        { ...loggingContext, reason: 'user_mismatch' },
      );
    }

    return {
      sourceSavingsGoalId: row.source_savings_goal_id,
      checkedAt: row.checked_at,
    };
  }

  /**
   * PUL-17 Lot C: all occurrences of a spread group across their months.
   * Cross-budget read; RLS scopes to the caller. Empty when not found/owned.
   */
  async findBySpreadGroupId(
    spreadGroupId: string,
  ): Promise<SpreadOccurrence[]> {
    const { data, error } = await this.supabaseProvider.client
      .from('budget_line')
      .select('*, monthly_budget!inner(month, year), transaction(amount)')
      .eq('spread_group_id', spreadGroupId);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED, error, {
        operation: 'findBySpreadGroupId',
        entityId: spreadGroupId,
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => {
      const line = this.encryption.decryptRowAmountFields(row, dek);
      return {
        budgetLineId: line.id,
        budgetId: line.budget_id,
        month: row.monthly_budget.month,
        year: row.monthly_budget.year,
        name: line.name,
        amount: line.amount,
        consumed: row.transaction.reduce(
          (sum, { amount }) =>
            sum +
            (amount ? this.encryption.tryDecryptAmount(amount, dek, 0) : 0),
          0,
        ),
        transactionCount: row.transaction.length,
        kind: line.kind,
        checkedAt: line.checked_at,
        ...fxFromRow(line),
      };
    });
  }

  /**
   * PUL-17 idempotency: the raw `BudgetLine[]` of a spread group, in the SAME
   * shape `createSpread` returns. Distinct from `findBySpreadGroupId` (which
   * returns the heavier `SpreadOccurrence` read model with the transaction-sum
   * join): the replay path only needs the lines to return them verbatim and to
   * derive the touched budgets for the healing recalculation. RLS scopes to the
   * caller; empty when not found/owned.
   */
  async findBudgetLinesBySpreadGroupId(
    spreadGroupId: string,
  ): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('spread_group_id', spreadGroupId)
      .order('created_at', { ascending: true });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED, error, {
        operation: 'findBudgetLinesBySpreadGroup',
        entityId: spreadGroupId,
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  /**
   * PUL-17 v1.1: decrypted spread SOURCE (a budget_line + its budget's
   * month/year M0). RLS scopes to the caller — throws NOT_FOUND for another
   * user's line (IDOR guard before any fan-out).
   */
  async findSpreadSource(id: string): Promise<SpreadSourceLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select('*, monthly_budget!inner(month, year, user_id)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        error,
        { operation: 'findSpreadSource', entityId: id },
        { id },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    const row = data as BudgetLineRow & {
      monthly_budget: { month: number; year: number; user_id: string };
    };
    return {
      ...toBudgetLineWithoutTags(
        this.encryption.decryptRowAmountFields(row, dek),
      ),
      month: row.monthly_budget.month,
      year: row.monthly_budget.year,
    };
  }

  async fetchBudgetIdForLine(id: string): Promise<string | null> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select('budget_id')
      .eq('id', id)
      .single();

    if (error) {
      // PGRST116 = "Searched for a single row but found 0 rows"
      if (error.code === 'PGRST116') return null;
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED, error, {
        operation: 'fetchBudgetIdForLine',
        entityId: id,
      });
    }

    return data?.budget_id ?? null;
  }

  async insert(input: BudgetLineCreateInput): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const insertRow = this.toInsertRow(input, encryptionKey);

    const { data: row, error } = await supabase
      .from('budget_line')
      .insert(insertRow)
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      const loggingContext = { operation: 'createBudgetLine' };

      throwIfLineWriteRefused(error, 'budget_line', loggingContext, {
        definition: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
        id: input.id,
      });

      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
        error,
        loggingContext,
      );
    }

    if (input.tagIds?.length) {
      try {
        await this.replaceTagLinks(row.id, input.tagIds, 'createBudgetLine');
      } catch (linkError) {
        // Compensation: a line without its requested tags must not survive.
        const { error: cleanupError } = await supabase
          .from('budget_line')
          .delete()
          .eq('id', row.id);
        if (cleanupError) {
          this.logger.warn(
            {
              operation: 'createBudgetLine.compensateTagFailure',
              entityId: row.id,
              err: cleanupError,
            },
            'Failed to delete budget line after tag linking failure',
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

  private async replaceTagLinks(
    budgetLineId: string,
    tagIds: string[],
    operation: string,
  ): Promise<void> {
    const rpc = this.supabaseProvider.client.rpc('replace_budget_line_tags', {
      p_budget_line_id: budgetLineId,
      p_tag_ids: tagIds,
    });
    await tagLinks.replaceTagLinks(rpc, {
      entityId: budgetLineId,
      operation,
      fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
    });
  }

  /**
   * PUL-17: set-based atomic fan-out — inserts N `one_off` lines (one per
   * `input`) sharing `spreadGroupId`, via the `create_budget_lines_spread` RPC.
   *
   * `source` (PUL-17 v1.1 Defect 2) lets the total-preserving spread-from flows
   * fold the source deletion INTO the same all-or-nothing RPC transaction, so a
   * fan-out failure leaves the source intact and nothing created (no double-count,
   * no money loss, no duplicate-on-retry). The additive create flow omits it.
   */
  async createSpread(
    spreadGroupId: string,
    inputs: BudgetLineCreateInput[],
    source?: SpreadDeleteSource,
  ): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const rpcLines = inputs.map((input) =>
      this.toSpreadRpcLine(input, encryptionKey),
    );
    const payload = parseRpcPayload(
      createBudgetLineSpreadListSchema,
      rpcLines,
      ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
      { operation: 'createSpreadBudgetLines' },
      { reason: 'Invalid spread RPC payload' },
    );

    const { data, error } = await supabase.rpc('create_budget_lines_spread', {
      p_spread_group_id: spreadGroupId,
      p_lines: payload as never,
      p_source_budget_line_id:
        source?.type === 'budget_line' ? source.id : undefined,
      p_source_transaction_id:
        source?.type === 'transaction' ? source.id : undefined,
    });

    if (error || !data) {
      this.throwSpreadRpcError(error, spreadGroupId);
    }

    const dek = await this.encryption.getDekFor(user);
    return data.map((row) => this.toEntity(row, dek));
  }

  /**
   * Translates the `create_budget_lines_spread` RPC failure into the right
   * error. Each branch matches an exact message the RPC RAISEs (P0001) — named
   * via a constant in rpc-payload.schemas so the SQL↔TS coupling is greppable:
   * - dup-group guard → a TYPED `SpreadGroupAlreadyExistsError` so the additive
   *   create use case catches it by `instanceof` and REPLAYs (idempotent retry),
   *   without sniffing strings in the application layer;
   * - source already consumed (concurrent double-tap / retry) → a 409 conflict
   *   instead of an opaque 500;
   * - anything else → a generic create failure (500).
   */
  private throwSpreadRpcError(
    error: PostgrestError | null,
    spreadGroupId: string,
  ): never {
    throwIfLineWriteRefused(error, 'budget_line', {
      operation: 'createSpreadBudgetLines',
    });
    if (error?.message?.includes(SPREAD_GROUP_EXISTS_RPC_MESSAGE)) {
      throw new SpreadGroupAlreadyExistsError(spreadGroupId);
    }
    if (error?.message?.includes(SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE)) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_SPREAD, error, {
        operation: 'createSpreadBudgetLines',
      });
    }
    throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED, error, {
      operation: 'createSpreadBudgetLines',
    });
  }

  private toSpreadRpcLine(input: BudgetLineCreateInput, dek: Buffer) {
    return {
      budget_id: input.budgetId,
      name: input.name,
      kind: input.kind,
      recurrence: input.recurrence,
      savings_goal_id: input.savingsGoalId ?? null,
      asset_id: input.assetId ?? null,
      account_id: input.accountId ?? null,
      ...encryptMoneyColumns(
        this.encryption,
        { amount: input.amount, ...fxOrNull(input) },
        dek,
      ),
    };
  }

  /**
   * PUL-292: atomic insert of the savings-withdrawal PAIR (income on M, saving
   * on M+1) sharing `groupId` — one multi-row statement, all-or-nothing under
   * RLS. A replayed `groupId` violates the partial UNIQUE index
   * `(savings_withdrawal_group_id, kind)` and throws the typed
   * `SavingsWithdrawalPairExistsError` for the use case to REPLAY.
   */
  async createSavingsWithdrawalPair(
    groupId: string,
    inputs: SavingsWithdrawalPairInputs,
  ): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const rows = [inputs.income, inputs.saving].map((input) => ({
      ...this.toInsertRow(input, encryptionKey),
      savings_withdrawal_group_id: groupId,
    }));

    const { data, error } = await supabase
      .from('budget_line')
      .insert(rows)
      .select();

    if (error || !data?.length) {
      this.throwSavingsWithdrawalInsertError(error, groupId);
    }

    const dek = await this.encryption.getDekFor(user);
    return data.map((row) => this.toEntity(row, dek));
  }

  /**
   * Translates the pair-insert failure into the right error. A 23505 on the
   * partial UNIQUE index `(savings_withdrawal_group_id, kind)` is the
   * idempotency guard firing on a replayed client key → a TYPED
   * `SavingsWithdrawalPairExistsError` so the use case REPLAYs (no
   * string-sniffing in the application layer). Anything else → generic 500.
   */
  private throwSavingsWithdrawalInsertError(
    error: PostgrestError | null,
    groupId: string,
  ): never {
    if (
      error?.code === '23505' &&
      error.message?.includes('savings_withdrawal')
    ) {
      throw new SavingsWithdrawalPairExistsError(groupId);
    }
    throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED, error, {
      operation: 'createSavingsWithdrawalPair',
    });
  }

  /**
   * PUL-292: the raw lines of a savings-withdrawal group (0, 1 or 2 — the
   * repayment may already be gone). RLS scopes to the caller; empty when not
   * found/owned.
   */
  async findBySavingsWithdrawalGroupId(groupId: string): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('savings_withdrawal_group_id', groupId)
      .order('created_at', { ascending: true });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED, error, {
        operation: 'findBySavingsWithdrawalGroup',
        entityId: groupId,
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  /**
   * PUL-292: grouped deletion in ONE statement (atomic). `pair` removes both
   * lines; `repayment` removes only the `saving` side, the income keeps its
   * group id (the « pris sur ton épargne » badge stays true).
   */
  async deleteSavingsWithdrawalGroup(
    groupId: string,
    scope: SavingsWithdrawalDeleteScope,
  ): Promise<void> {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('budget_line')
      .delete()
      .eq('savings_withdrawal_group_id', groupId);
    if (scope === 'repayment') {
      query = query.eq('kind', 'saving');
    }
    const { error } = await query;

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_DELETE_FAILED, error, {
        operation: 'deleteSavingsWithdrawalGroup',
        entityId: groupId,
        scope,
      });
    }
  }

  async update(id: string, patch: BudgetLineUpdatePatch): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureUserDEK(
      user.id,
      user.clientKey,
    );
    const updateRow = this.toUpdateRow(patch, encryptionKey);

    if (patch.tagIds !== undefined) {
      const row = await tagLinks.updateTaggedEntity(
        supabase.rpc('update_budget_line_with_tags', {
          p_budget_line_id: id,
          p_patch: updateRow,
          p_tag_ids: patch.tagIds,
        }),
        {
          entityId: id,
          operation: 'updateBudgetLine',
          resource: 'budget_line',
          parentNotFoundMessage: 'Budget line not found',
          notFoundErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
          fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
          duplicateErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
        },
      );
      const dek = await this.encryption.getDekFor(user);
      return { ...this.toEntity(row, dek), tagIds: patch.tagIds };
    }

    const query = Object.keys(updateRow).length
      ? supabase
          .from('budget_line')
          .update(updateRow)
          .eq('id', id)
          .select(BUDGET_LINE_WITH_TAGS_SELECT)
          .single()
      : supabase
          .from('budget_line')
          .select(BUDGET_LINE_WITH_TAGS_SELECT)
          .eq('id', id)
          .single();

    const { data: row, error } = await query;

    if (error || !row) {
      const loggingContext = { operation: 'updateBudgetLine', entityId: id };

      // PGRST116 = "Searched for a single row but found 0 rows"
      if (!error || error.code === 'PGRST116') {
        throw queryFailed(
          ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
          error,
          loggingContext,
          { id },
        );
      }

      throwIfLineWriteRefused(error, 'budget_line', loggingContext, {
        definition: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
        id,
      });

      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        error,
        loggingContext,
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(row, dek);
  }

  /**
   * Atomic, race-guarded move of an unchecked line to another budget (PUL-22).
   * The guard (`budget_id = :source AND checked_at IS NULL`) lets a concurrent
   * check/move win exactly once. Never round-trips `amount` (ciphertext kept).
   */
  async postpone(
    id: string,
    sourceBudgetId: string,
    targetBudgetId: string,
  ): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const { data: row, error } = await supabase
      .from('budget_line')
      .update({
        budget_id: targetBudgetId,
        template_line_id: null,
        is_manually_adjusted: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('budget_id', sourceBudgetId)
      .eq('recurrence', 'one_off')
      .is('checked_at', null)
      .is('spread_group_id', null)
      .is('savings_withdrawal_group_id', null)
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      throw queryFailed(
        ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
        error,
        { operation: 'postponeBudgetLine', entityId: id },
        { resource: 'budget_line' },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(row, dek);
  }

  async hasAllocatedTransactions(budgetLineId: string): Promise<boolean> {
    const supabase = this.supabaseProvider.client;
    const { count, error } = await supabase
      .from('transaction')
      .select('id', { count: 'exact', head: true })
      .eq('budget_line_id', budgetLineId);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED, error, {
        operation: 'hasAllocatedTransactions',
        entityId: budgetLineId,
      });
    }

    return (count ?? 0) > 0;
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase.from('budget_line').delete().eq('id', id);

    if (error) {
      const loggingContext = { operation: 'deleteBudgetLine', entityId: id };

      throwIfRetryableConflict(error, 'budget_line', loggingContext);

      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_DELETE_FAILED,
        error,
        loggingContext,
        { id },
      );
    }
  }

  async fetchTemplateLineById(
    templateLineId: string,
  ): Promise<Omit<TemplateLine, 'tagIds'>> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template_line')
      .select(
        'name, amount, kind, recurrence, original_amount, original_currency, target_currency, exchange_rate, id, created_at, updated_at, description, template_id, savings_goal_id, asset_id, account_id',
      )
      .eq('id', templateLineId)
      .single();

    if (error || !data) {
      throw queryFailed(
        ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
        error,
        { operation: 'fetchTemplateLineById', entityId: templateLineId },
        { id: templateLineId },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return toTemplateLineWithoutTags(
      this.encryption.decryptRowAmountFields(data, dek),
    );
  }

  async toggleCheckRpc(id: string): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .rpc('toggle_budget_line_check', {
        p_budget_line_id: id,
      })
      .single();

    if (error || !data) {
      const loggingContext = { operation: 'toggleCheck', entityId: id };

      throwIfRetryableConflict(error, 'budget_line', loggingContext);

      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        error,
        loggingContext,
      );
    }

    const tagIds = await tagLinks.fetchTagIds(
      supabase,
      {
        junctionTable: 'budget_line_tag',
        fkColumn: 'budget_line_id',
      },
      id,
      'toggleCheck',
      ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
    );

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      ...this.toEntity(data, dek),
      tagIds,
    };
  }

  async checkUncheckedTransactionsRpc(
    id: string,
  ): Promise<Omit<Transaction, 'tagIds'>[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase.rpc('check_unchecked_transactions', {
      p_budget_line_id: id,
    });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED, error, {
        operation: 'checkTransactions',
        entityId: id,
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    // This route has always answered null for the savings source of a withdrawal
    // and for both accounts, whatever the row holds.
    return data.map((row) => ({
      ...toTransactionWithoutTags(
        this.encryption.decryptRowAmountFields(row, dek),
      ),
      accountId: null,
      assetId: null,
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: null,
    }));
  }

  private toEntity(row: BudgetLineRowWithTags, dek: Buffer): BudgetLine {
    return toBudgetLine(this.encryption.decryptRowAmountFields(row, dek));
  }

  private toInsertRow(
    input: BudgetLineCreateInput,
    dek: Buffer,
  ): BudgetLineInsert {
    return {
      ...(input.id ? { id: input.id } : {}),
      budget_id: input.budgetId,
      template_line_id: input.templateLineId ?? null,
      savings_goal_id: input.savingsGoalId ?? null,
      asset_id: input.assetId ?? null,
      account_id: input.accountId ?? null,
      // Le nom instantané est absent volontairement : `enforce_budget_line_savings_goal_source`
      // le pose depuis la ligne d'objectif qu'il lit déjà pour valider le tenant.
      source_savings_goal_id: input.sourceSavingsGoalId ?? null,
      name: input.name,
      kind: input.kind,
      recurrence: input.recurrence,
      is_manually_adjusted: input.isManuallyAdjusted ?? false,
      checked_at: input.checkedAt ?? null,
      ...encryptMoneyColumns(
        this.encryption,
        { amount: input.amount, ...fxOrNull(input) },
        dek,
      ),
    };
  }

  private toUpdateRow(
    patch: BudgetLineUpdatePatch,
    dek: Buffer,
  ): BudgetLineUpdate {
    const row: BudgetLineUpdate = {
      ...definedOnly({
        name: patch.name,
        kind: patch.kind,
        recurrence: patch.recurrence,
        template_line_id: patch.templateLineId,
        savings_goal_id: patch.savingsGoalId,
        asset_id: patch.assetId,
        account_id: patch.accountId,
        is_manually_adjusted: patch.isManuallyAdjusted,
      }),
      ...encryptMoneyColumns(this.encryption, patch, dek),
    };
    if (Object.keys(row).length || patch.tagIds !== undefined) {
      row.updated_at = new Date().toISOString();
    }
    return row;
  }
}

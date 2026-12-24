import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import type { PostgrestError } from '@supabase/supabase-js';
import { ZodError } from 'zod';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/encryption.tokens';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { mapCurrencyNonAmountMetadataToDb } from '@common/utils/currency-metadata.mapper';
import { throwIfAssetLinkRefused } from '@common/utils/asset-link';
import { throwIfRetryableConflict } from '@common/utils/postgres-conflict';
import {
  isSavingsGoalLinkDenied,
  isSavingsGoalLinkOutsideHorizon,
} from '@common/utils/savings-goal-link';
import * as tagLinks from '@common/utils/tag-links.util';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { BudgetLineRepositoryPort } from '../../domain/ports/budget-line-repository.port';
import type {
  BudgetLine,
  BudgetLineAccess,
  BudgetLineCheckedTransaction,
  BudgetLineCreateInput,
  BudgetLineUpdatePatch,
  BudgetLineInsert,
  BudgetLineRow,
  BudgetLineUpdate,
  SavingsWithdrawalDeleteScope,
  SavingsWithdrawalPairInputs,
  SpreadDeleteSource,
  SpreadOccurrence,
  SpreadSourceLine,
  TemplateLine,
  TransactionRow,
} from '../../domain/budget-line.entity';
import type { TemplateLineRow } from '@modules/budget-template/domain/budget-template.entity';
import {
  createBudgetLineSpreadListSchema,
  SPREAD_GROUP_EXISTS_RPC_MESSAGE,
  SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE,
  type CreateBudgetLineSpreadItem,
} from './schemas/rpc-payload.schemas';
import { SpreadGroupAlreadyExistsError } from '../../domain/spread-group-conflict.error';
import { SavingsWithdrawalPairExistsError } from '../../domain/savings-withdrawal-conflict.error';
import { SupabaseBudgetLineSpreadReader } from './supabase-budget-line-spread.reader';

/** Embed junction rows so every read maps to BudgetLine.tagIds in one query. */
const BUDGET_LINE_WITH_TAGS_SELECT = '*, budget_line_tag(tag_id)';

type BudgetLineRowWithTags = BudgetLineRow & {
  budget_line_tag?: { tag_id: string }[];
};

@Injectable()
export class SupabaseBudgetLineRepository implements BudgetLineRepositoryPort {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
    @InjectPinoLogger(SupabaseBudgetLineRepository.name)
    private readonly logger: InfoLogger,
    private readonly spreadReader: SupabaseBudgetLineSpreadReader,
  ) {}

  async findById(id: string): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id },
        {
          operation: 'getBudgetLine',
          entityId: id,
          entityType: 'budget_line',
          supabaseError: error,
        },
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

    const loggingContext = {
      operation: 'validateAccess',
      entityId: id,
      entityType: 'budget_line',
      userId,
      supabaseError: error,
    };

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id },
        loggingContext,
        { cause: error ?? undefined },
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
        { cause: undefined },
      );
    }

    return {
      sourceSavingsGoalId: row.source_savings_goal_id,
      checkedAt: row.checked_at,
    };
  }

  async findByBudgetId(budgetId: string): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('budget_id', budgetId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'listBudgetLinesByBudget',
          entityId: budgetId,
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

  async findBySpreadGroupId(
    spreadGroupId: string,
  ): Promise<SpreadOccurrence[]> {
    return this.spreadReader.findOccurrences(spreadGroupId);
  }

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
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'findBudgetLinesBySpreadGroup',
          entityId: spreadGroupId,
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

  async findSpreadSource(id: string): Promise<SpreadSourceLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select('*, monthly_budget!inner(month, year, user_id)')
      .eq('id', id)
      .single();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id },
        {
          operation: 'findSpreadSource',
          entityId: id,
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error ?? undefined },
      );
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    const row = data as BudgetLineRow & {
      monthly_budget: { month: number; year: number; user_id: string };
    };
    const decrypted = this.encryption.decryptRowAmountFields(row, dek);
    return {
      id: decrypted.id,
      budgetId: decrypted.budget_id,
      savingsGoalId: decrypted.savings_goal_id,
      assetId: decrypted.asset_id,
      accountId: decrypted.account_id,
      month: row.monthly_budget.month,
      year: row.monthly_budget.year,
      name: decrypted.name,
      amount: decrypted.amount,
      originalAmount: decrypted.original_amount,
      originalCurrency:
        decrypted.original_currency as SpreadSourceLine['originalCurrency'],
      targetCurrency:
        decrypted.target_currency as SpreadSourceLine['targetCurrency'],
      exchangeRate: decrypted.exchange_rate,
      kind: decrypted.kind,
      recurrence: decrypted.recurrence,
      spreadGroupId: decrypted.spread_group_id,
      savingsWithdrawalGroupId: decrypted.savings_withdrawal_group_id,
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
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'fetchBudgetIdForLine',
          entityId: id,
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return data?.budget_id ?? null;
  }

  async insert(input: BudgetLineCreateInput): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const insertRow = await this.toInsertRow(input, user);

    const { data: row, error } = await supabase
      .from('budget_line')
      .insert(insertRow)
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .single();

    if (error || !row) {
      const loggingContext = {
        operation: 'createBudgetLine',
        entityType: 'budget_line',
        supabaseError: error,
      };

      if (error?.code === '23505') {
        throw new BusinessException(
          ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
          { id: input.id },
          loggingContext,
          { cause: error },
        );
      }

      // enforce_asset_line_link trigger: foreign asset or wrong direction.
      throwIfAssetLinkRefused(error, loggingContext);

      // enforce_savings_goal_line_link trigger: deleted/foreign goal tagged.
      if (isSavingsGoalLinkDenied(error)) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
          undefined,
          loggingContext,
          { cause: error ?? undefined },
        );
      }

      // Same trigger, horizon branch: the budget's period is past the goal's
      // pay-day-aware deadline. Business rejection, not a server fault.
      if (isSavingsGoalLinkOutsideHorizon(error)) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
          undefined,
          loggingContext,
          { cause: error },
        );
      }

      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
        undefined,
        loggingContext,
        { cause: error ?? undefined },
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
    await tagLinks.replaceTagLinks(this.supabaseProvider.client, {
      rpcName: 'replace_budget_line_tags',
      entityId: budgetLineId,
      tagIds,
      operation,
      entityType: 'budget_line_tag',
      userId: this.supabaseProvider.user.id,
      fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
    });
  }

  async createSpread(
    spreadGroupId: string,
    inputs: BudgetLineCreateInput[],
    source?: SpreadDeleteSource,
  ): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const rpcLines = await Promise.all(
      inputs.map((input) => this.toSpreadRpcLine(input, user)),
    );
    const payload = this.parseSpreadPayload(rpcLines);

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
    throwIfAssetLinkRefused(error, {
      operation: 'createSpreadBudgetLines',
      entityType: 'budget_line',
    });
    if (isSavingsGoalLinkOutsideHorizon(error)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
        undefined,
        { operation: 'createSpreadBudgetLines', entityType: 'budget_line' },
        { cause: error ?? undefined },
      );
    }
    if (isSavingsGoalLinkDenied(error)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
        undefined,
        { operation: 'createSpreadBudgetLines', entityType: 'budget_line' },
        { cause: error ?? undefined },
      );
    }
    if (error?.message?.includes(SPREAD_GROUP_EXISTS_RPC_MESSAGE)) {
      throw new SpreadGroupAlreadyExistsError(spreadGroupId);
    }
    if (error?.message?.includes(SPREAD_SOURCE_UNAVAILABLE_RPC_MESSAGE)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_SPREAD,
        undefined,
        { operation: 'createSpreadBudgetLines', entityType: 'budget_line' },
        { cause: error },
      );
    }
    throw new BusinessException(
      ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
      undefined,
      {
        operation: 'createSpreadBudgetLines',
        entityType: 'budget_line',
        supabaseError: error,
      },
      { cause: error ?? undefined },
    );
  }

  private parseSpreadPayload(
    rpcLines: CreateBudgetLineSpreadItem[],
  ): CreateBudgetLineSpreadItem[] {
    try {
      return createBudgetLineSpreadListSchema.parse(rpcLines);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BusinessException(
          ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
          { reason: 'Invalid spread RPC payload' },
          {
            operation: 'createSpreadBudgetLines',
            entityType: 'budget_line',
            validationErrors: error.issues,
          },
          { cause: error },
        );
      }
      throw error;
    }
  }

  private async toSpreadRpcLine(
    input: BudgetLineCreateInput,
    user: AuthenticatedUser,
  ): Promise<CreateBudgetLineSpreadItem> {
    const { amount } = await this.encryption.prepareAmountData(
      input.amount,
      user.id,
      user.clientKey,
    );
    const originalAmount = await this.encryption.encryptOptionalAmount(
      input.originalAmount,
      user.id,
      user.clientKey,
    );

    return {
      budget_id: input.budgetId,
      name: input.name,
      amount,
      kind: input.kind,
      recurrence: input.recurrence,
      savings_goal_id: input.savingsGoalId ?? null,
      asset_id: input.assetId ?? null,
      account_id: input.accountId ?? null,
      original_amount: originalAmount,
      original_currency: input.originalCurrency ?? null,
      target_currency: input.targetCurrency ?? null,
      exchange_rate: input.exchangeRate ?? null,
    };
  }

  async createSavingsWithdrawalPair(
    groupId: string,
    inputs: SavingsWithdrawalPairInputs,
  ): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const [incomeRow, savingRow] = await Promise.all([
      this.toInsertRow(inputs.income, user),
      this.toInsertRow(inputs.saving, user),
    ]);
    const rows = [incomeRow, savingRow].map((row) => ({
      ...row,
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
    throw new BusinessException(
      ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED,
      undefined,
      {
        operation: 'createSavingsWithdrawalPair',
        entityType: 'budget_line',
        supabaseError: error,
      },
      { cause: error ?? undefined },
    );
  }

  async findBySavingsWithdrawalGroupId(groupId: string): Promise<BudgetLine[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('budget_line')
      .select(BUDGET_LINE_WITH_TAGS_SELECT)
      .eq('savings_withdrawal_group_id', groupId)
      .order('created_at', { ascending: true });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'findBySavingsWithdrawalGroup',
          entityId: groupId,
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
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_DELETE_FAILED,
        undefined,
        {
          operation: 'deleteSavingsWithdrawalGroup',
          entityId: groupId,
          entityType: 'budget_line',
          scope,
          supabaseError: error,
        },
        { cause: error },
      );
    }
  }

  async update(id: string, patch: BudgetLineUpdatePatch): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const updateRow = await this.toUpdateRow(patch, user);

    if (patch.tagIds !== undefined) {
      const row = await tagLinks.updateTaggedEntity<BudgetLineRow>(supabase, {
        rpcName: 'update_budget_line_with_tags',
        entityId: id,
        patch: updateRow,
        tagIds: patch.tagIds,
        operation: 'updateBudgetLine',
        entityType: 'budget_line',
        parentNotFoundMessage: 'Budget line not found',
        notFoundErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        fallbackErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        duplicateErrorDef: ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
      });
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
      const loggingContext = {
        operation: 'updateBudgetLine',
        entityId: id,
        entityType: 'budget_line',
        supabaseError: error,
      };

      throwIfRetryableConflict(error, 'budget_line', loggingContext);

      // PGRST116 = "Searched for a single row but found 0 rows"
      if (!error || error.code === 'PGRST116') {
        throw new BusinessException(
          ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
          { id },
          loggingContext,
          { cause: error ?? undefined },
        );
      }

      if (error.code === '23505') {
        throw new BusinessException(
          ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_EXISTS,
          { id },
          loggingContext,
          { cause: error },
        );
      }

      throwIfAssetLinkRefused(error, loggingContext);

      // enforce_savings_goal_line_link trigger: deleted/foreign goal tagged.
      if (isSavingsGoalLinkDenied(error)) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
          undefined,
          loggingContext,
          { cause: error },
        );
      }

      // Same trigger, horizon branch: re-tagging a line onto a goal whose
      // deadline precedes its budget's period.
      if (isSavingsGoalLinkOutsideHorizon(error)) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_LINE_OUTSIDE_HORIZON,
          undefined,
          loggingContext,
          { cause: error },
        );
      }

      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        undefined,
        loggingContext,
        { cause: error },
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(row, dek);
  }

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
      throw new BusinessException(
        ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
        { resource: 'budget_line' },
        {
          operation: 'postponeBudgetLine',
          entityId: id,
          entityType: 'budget_line',
          supabaseError: error,
        },
        { cause: error ?? undefined },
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
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'hasAllocatedTransactions',
          entityId: budgetLineId,
          entityType: 'transaction',
          supabaseError: error,
        },
        { cause: error },
      );
    }

    return (count ?? 0) > 0;
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase.from('budget_line').delete().eq('id', id);

    if (error) {
      const loggingContext = {
        operation: 'deleteBudgetLine',
        entityId: id,
        entityType: 'budget_line',
        supabaseError: error,
      };

      throwIfRetryableConflict(error, 'budget_line', loggingContext);

      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_DELETE_FAILED,
        { id },
        loggingContext,
        { cause: error },
      );
    }
  }

  async fetchTemplateLineById(templateLineId: string): Promise<TemplateLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('template_line')
      .select(
        'name, amount, kind, recurrence, original_amount, original_currency, target_currency, exchange_rate, id, created_at, updated_at, description, template_id, savings_goal_id, asset_id, account_id',
      )
      .eq('id', templateLineId)
      .single();

    if (error || !data) {
      throw new BusinessException(ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND, {
        id: templateLineId,
      });
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toTemplateLine(data, dek);
  }

  async toggleCheckRpc(id: string): Promise<BudgetLine> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .rpc('toggle_budget_line_check', {
        p_budget_line_id: id,
      })
      .single();

    if (error || !data) {
      const loggingContext = {
        operation: 'toggleCheck',
        entityId: id,
        entityType: 'budget_line',
        supabaseError: error,
      };

      throwIfRetryableConflict(error, 'budget_line', loggingContext);

      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        undefined,
        loggingContext,
        { cause: error ?? undefined },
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
  ): Promise<BudgetLineCheckedTransaction[]> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase.rpc('check_unchecked_transactions', {
      p_budget_line_id: id,
    });

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_UPDATE_FAILED,
        undefined,
        {
          operation: 'checkTransactions',
          entityId: id,
          entityType: 'budget_line',
          supabaseError: error,
        },
      );
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toTransactionEntity(row, dek));
  }

  private toEntity(row: BudgetLineRowWithTags, dek: Buffer): BudgetLine {
    const decrypted = this.encryption.decryptRowAmountFields(row, dek);
    return {
      id: decrypted.id,
      budgetId: decrypted.budget_id,
      templateLineId: decrypted.template_line_id,
      savingsGoalId: decrypted.savings_goal_id,
      assetId: decrypted.asset_id,
      accountId: decrypted.account_id,
      spreadGroupId: decrypted.spread_group_id,
      savingsWithdrawalGroupId: decrypted.savings_withdrawal_group_id,
      sourceSavingsGoalId: decrypted.source_savings_goal_id,
      sourceSavingsGoalName: decrypted.source_savings_goal_name,
      name: decrypted.name,
      amount: decrypted.amount,
      originalAmount: decrypted.original_amount,
      originalCurrency: decrypted.original_currency,
      targetCurrency: decrypted.target_currency,
      exchangeRate: decrypted.exchange_rate,
      kind: decrypted.kind,
      recurrence: decrypted.recurrence,
      tagIds: (row.budget_line_tag ?? []).map((link) => link.tag_id),
      isManuallyAdjusted: decrypted.is_manually_adjusted,
      checkedAt: decrypted.checked_at,
      createdAt: decrypted.created_at,
      updatedAt: decrypted.updated_at,
    };
  }

  private toTemplateLine(row: TemplateLineRow, dek: Buffer): TemplateLine {
    return {
      id: row.id,
      templateId: row.template_id,
      savingsGoalId: row.savings_goal_id ?? null,
      assetId: row.asset_id ?? null,
      accountId: row.account_id ?? null,
      name: row.name,
      amount: row.amount
        ? this.encryption.tryDecryptAmount(row.amount, dek, 0)
        : 0,
      originalAmount: row.original_amount
        ? this.encryption.tryDecryptAmount(row.original_amount, dek, null)
        : null,
      originalCurrency:
        row.original_currency as TemplateLine['originalCurrency'],
      targetCurrency: row.target_currency as TemplateLine['targetCurrency'],
      exchangeRate: row.exchange_rate,
      kind: row.kind,
      recurrence: row.recurrence,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toTransactionEntity(
    row: TransactionRow,
    dek: Buffer,
  ): BudgetLineCheckedTransaction {
    const decrypted = this.encryption.decryptRowAmountFields(row, dek);
    return {
      id: decrypted.id,
      budgetId: decrypted.budget_id,
      budgetLineId: decrypted.budget_line_id,
      name: decrypted.name,
      amount: decrypted.amount,
      originalAmount: decrypted.original_amount,
      originalCurrency: decrypted.original_currency,
      targetCurrency: decrypted.target_currency,
      exchangeRate: decrypted.exchange_rate,
      kind: decrypted.kind,
      transactionDate: decrypted.transaction_date,
      checkedAt: decrypted.checked_at,
      createdAt: decrypted.created_at,
      updatedAt: decrypted.updated_at,
    };
  }

  private async toInsertRow(
    input: BudgetLineCreateInput,
    user: AuthenticatedUser,
  ): Promise<BudgetLineInsert> {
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
      template_line_id: input.templateLineId ?? null,
      savings_goal_id: input.savingsGoalId ?? null,
      asset_id: input.assetId ?? null,
      account_id: input.accountId ?? null,
      // Le nom instantané est absent volontairement : `enforce_budget_line_savings_goal_source`
      // le pose depuis la ligne d'objectif qu'il lit déjà pour valider le tenant.
      source_savings_goal_id: input.sourceSavingsGoalId ?? null,
      name: input.name,
      amount: encryptedAmount,
      original_amount: encryptedOriginalAmount,
      ...mapCurrencyNonAmountMetadataToDb(
        {
          originalCurrency: input.originalCurrency,
          targetCurrency: input.targetCurrency,
          exchangeRate: input.exchangeRate,
        },
        { userId: user.id },
      ),
      kind: input.kind,
      recurrence: input.recurrence,
      is_manually_adjusted: input.isManuallyAdjusted ?? false,
      checked_at: input.checkedAt ?? null,
    };
  }

  private async toUpdateRow(
    patch: BudgetLineUpdatePatch,
    user: AuthenticatedUser,
  ): Promise<BudgetLineUpdate> {
    const updateData: BudgetLineUpdate = this.buildScalarUpdates(patch);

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

  private buildScalarUpdates(patch: BudgetLineUpdatePatch): BudgetLineUpdate {
    const updateData: BudgetLineUpdate = {};
    if (patch.name !== undefined) updateData.name = patch.name;
    if (patch.kind !== undefined) updateData.kind = patch.kind;
    if (patch.recurrence !== undefined)
      updateData.recurrence = patch.recurrence;
    if (patch.templateLineId !== undefined) {
      updateData.template_line_id = patch.templateLineId;
    }
    if (patch.savingsGoalId !== undefined) {
      updateData.savings_goal_id = patch.savingsGoalId;
    }
    if (patch.assetId !== undefined) {
      updateData.asset_id = patch.assetId;
    }
    if (patch.accountId !== undefined) {
      updateData.account_id = patch.accountId;
    }
    if (patch.isManuallyAdjusted !== undefined) {
      updateData.is_manually_adjusted = patch.isManuallyAdjusted;
    }
    if (patch.checkedAt !== undefined) {
      updateData.checked_at = patch.checkedAt;
    }
    return updateData;
  }
}

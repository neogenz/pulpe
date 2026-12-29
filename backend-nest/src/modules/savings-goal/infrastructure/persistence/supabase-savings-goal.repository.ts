import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import type { PostgrestError, QueryData } from '@supabase/supabase-js';
import { ZodError } from 'zod';
import {
  periodIndex,
  savingsGoalDeletionImpactSchema,
  type BudgetLine,
  type BudgetPeriod,
  type SavingsGoalDeletionCommand,
  type SavingsGoalDeletionImpact,
  type SavingsGoalGenerationStop,
} from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { queryFailed } from '@common/exceptions/query-failed';
import { requireRow } from '@common/exceptions/require-row';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { isRetryableTransactionConflict } from '@common/utils/postgres-conflict';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import { POSTGREST_PAGE_SIZE } from '@common/utils/postgrest-pagination';
import { isSavingsGoalLinkDenied } from '@common/utils/savings-goal-link';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import {
  fxOrNull,
  parseCurrency,
} from '@common/utils/currency-metadata.mapper';
import { definedOnly, encryptAmounts } from '@common/utils/row-encoders';
import {
  toBudgetLineWithoutTags,
  toTransaction,
} from '@common/utils/row-decoders';
import type { Database, Tables } from '../../../../types/database.types';
import type {
  SavingsGoal,
  SavingsGoalContribution,
  SavingsGoalCreateInput,
  SavingsGoalGenerationStopResult,
  SavingsGoalInsert,
  SavingsGoalLedger,
  SavingsGoalPlanApplyResult,
  SavingsGoalPlanMonthAdjustment,
  SavingsGoalPlanWithdrawalAdjustment,
  SavingsGoalRow,
  SavingsGoalTargetDateReconciliationCommand,
  SavingsGoalTargetDateReconciliationResult,
  SavingsGoalUpdatePatch,
} from '../../domain/savings-goal.entity';
import {
  applySavingsGoalPlanLineListSchema,
  applySavingsGoalPlanWithdrawalListSchema,
  reconcileSavingsGoalTargetDatePatchSchema,
} from './schemas/rpc-payload.schemas';

type BudgetLineRow = Tables<'budget_line'>;

interface RpcFailures {
  /** Answered when a concurrent write wins, instead of CONCURRENT_MODIFICATION. */
  concurrent?: ErrorDefinition;
  /** Message the SQL function RAISEs, word for word, and the error it means. */
  raised: Record<string, ErrorDefinition>;
  fallback: ErrorDefinition;
}

/** By RPC. A conflict means that what the user saw has changed since: refetch. */
const RPC_FAILURES = {
  applySavingsGoalPlan: {
    raised: {
      'Plan line already checked': ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT,
      'Plan line in past period': ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT,
      'Plan withdrawal already realized':
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT,
      'Savings goal balance changed':
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT,
      'Plan withdrawal budget missing':
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE,
      'Plan line not linked': ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_LINE_INVALID,
    },
    fallback: ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_APPLY_FAILED,
  },
  applySavingsGoalGenerationStop: {
    raised: {
      'Savings goal release conflict':
        ERROR_DEFINITIONS.SAVINGS_GOAL_GENERATION_STOP_CONFLICT,
      'Savings goal line not linked':
        ERROR_DEFINITIONS.SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID,
    },
    fallback: ERROR_DEFINITIONS.SAVINGS_GOAL_GENERATION_STOP_FAILED,
  },
  reconcileSavingsGoalTargetDate: {
    raised: {
      'Savings goal release conflict':
        ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_CONFLICT,
      'Savings goal line not linked':
        ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_CONFLICT,
    },
    fallback: ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_FAILED,
  },
  applySavingsGoalDeletion: {
    // Clients reload the deletion preview on this code.
    concurrent: ERROR_DEFINITIONS.SAVINGS_GOAL_DELETION_IMPACT_CHANGED,
    raised: {
      'Savings goal deletion impact changed':
        ERROR_DEFINITIONS.SAVINGS_GOAL_DELETION_IMPACT_CHANGED,
    },
    fallback: ERROR_DEFINITIONS.SAVINGS_GOAL_DELETE_FAILED,
  },
} satisfies Record<string, RpcFailures>;

const sumAmounts = (rows: readonly { amount: number }[]): number =>
  rows.reduce((total, row) => total + row.amount, 0);

/**
 * The first page of every relation shares one SQL snapshot. `budget_line` points at
 * `savings_goal` twice, so each embed names its foreign key. No `!inner` on the
 * lines: a goal that has none must still come back.
 */
const LEDGER_COLUMNS = `*,
  lines:budget_line!budget_line_savings_goal_id_fkey(
    id, amount, kind, checked_at, is_manually_adjusted, monthly_budget!inner(month, year),
    transactions:transaction!transaction_budget_line_id_fkey(amount, kind, checked_at)
  ),
  withdrawals:transaction!transaction_source_savings_goal_id_fkey(
    id, budget_id, budget_line_id, name, amount, transaction_date, checked_at,
    monthly_budget!inner(month, year)
  ),
  planned_withdrawals:budget_line!budget_line_source_savings_goal_id_fkey(
    id, budget_id, name, amount, is_savings_goal_plan_adjustment,
    monthly_budget!inner(month, year)
  ),
  plan_withdrawals:savings_goal_plan_withdrawal!savings_goal_plan_withdrawal_savings_goal_id_fkey(
    id, amount, month, year
  )`;

const CONTRIBUTION_COLUMNS = `lines:budget_line!budget_line_savings_goal_id_fkey(
    id, name, amount, checked_at, monthly_budget!inner(month, year),
    transactions:transaction!transaction_budget_line_id_fkey(*, transaction_tag(tag_id))
  )`;

/** Each column under its name in the answer; the revision is read with the rows it certifies. */
const DELETION_IMPACT_COLUMNS = `id, balance_revision,
  templateLines:template_line!template_line_savings_goal_id_fkey(
    lineId:id, name, amount, recurrence, updatedAt:updated_at,
    template!inner(templateId:id, templateName:name)
  ),
  lines:budget_line!budget_line_savings_goal_id_fkey(
    lineId:id, name, amount, recurrence, checkedAt:checked_at, updatedAt:updated_at,
    account:asset!budget_line_account_id_fkey(separated:separated_from_budget),
    monthly_budget!inner(budgetId:id, month, year),
    transactions:transaction!transaction_budget_line_id_fkey(
      id, budgetId:budget_id, budgetLineId:budget_line_id, name, amount, kind,
      transactionDate:transaction_date, checkedAt:checked_at,
      createdAt:created_at, updatedAt:updated_at, originalAmount:original_amount,
      originalCurrency:original_currency, targetCurrency:target_currency,
      exchangeRate:exchange_rate
    )
  ),
  withdrawals:transaction!transaction_source_savings_goal_id_fkey(
    transactionId:id, budgetId:budget_id, name, amount,
    transactionDate:transaction_date
  )`;

/** The database compares `updatedAt` as text: never go through a Date, which drops the microseconds. */
const toRevision = (rows: { id: string; updatedAt: string }[]) =>
  rows
    .map(({ id, updatedAt }) => ({ id, updatedAt }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));

type DeletionImpactRow = QueryData<
  ReturnType<SupabaseSavingsGoalRepository['selectDeletionImpact']>
>[number];

type LedgerRow = QueryData<
  ReturnType<SupabaseSavingsGoalRepository['selectLedgers']>
>[number];

@Injectable()
export class SupabaseSavingsGoalRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  async findAll(): Promise<SavingsGoal[]> {
    const supabase = this.supabaseProvider.client;
    // RLS already isolates, but the explicit filter hands the planner the
    // savings_goal(user_id) index (project Supabase rule).
    const { data, error } = await supabase
      .from('savings_goal')
      .select('*')
      .eq('user_id', this.supabaseProvider.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED, error, {
        operation: 'listSavingsGoals',
      });
    }

    if (!data?.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map((row) => this.toEntity(row, dek));
  }

  async findById(id: string): Promise<SavingsGoal> {
    const answer = await this.supabaseProvider.client
      .from('savings_goal')
      .select('*')
      .eq('id', id)
      .eq('user_id', this.supabaseProvider.user.id)
      .maybeSingle();
    const row = requireRow(answer, id, {
      failed: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
      missing: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
      operation: 'getSavingsGoal',
    });

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(row, dek);
  }

  async insert(input: SavingsGoalCreateInput): Promise<SavingsGoal> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureDekFor(user);
    const row = this.toInsertRow(input, user.id, encryptionKey);

    const { data, error } = await supabase
      .from('savings_goal')
      .insert(row)
      .select('*')
      .single();

    if (error || !data) {
      throw queryFailed(ERROR_DEFINITIONS.SAVINGS_GOAL_CREATE_FAILED, error, {
        operation: 'createSavingsGoal',
      });
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(data, dek);
  }

  async update(
    id: string,
    patch: SavingsGoalUpdatePatch,
  ): Promise<SavingsGoal> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureDekFor(user);
    const updateRow = this.toUpdateRow(patch, encryptionKey);

    const { data, error } = await supabase
      .from('savings_goal')
      .update(updateRow)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.SAVINGS_GOAL_UPDATE_FAILED,
        error,
        { operation: 'updateSavingsGoal', entityId: id },
        { id },
      );
    }

    if (!data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
        { id },
        { operation: 'updateSavingsGoal', entityId: id },
      );
    }

    const dek = await this.encryption.getDekFor(user);
    return this.toEntity(data, dek);
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    // FK budget_line/template_line.savings_goal_id ON DELETE SET NULL unlinks
    // the tagged lines atomically — no line is ever deleted.
    const { error } = await supabase.from('savings_goal').delete().eq('id', id);

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.SAVINGS_GOAL_DELETE_FAILED,
        error,
        { operation: 'deleteSavingsGoal', entityId: id },
        { id },
      );
    }
  }

  async getDeletionImpact(goalId: string): Promise<SavingsGoalDeletionImpact> {
    const operation = 'getSavingsGoalDeletionImpact';
    const answer = await this.selectDeletionImpact(goalId).maybeSingle();
    const row = requireRow(answer, goalId, {
      failed: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
      missing: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
      operation,
    });

    try {
      const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
      await this.completeGoal(row);
      return this.toDeletionImpact(row, dek);
    } catch (error) {
      if (error instanceof BusinessException) throw error;
      throw queryFailed(
        ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
        error,
        {
          operation,
          entityId: goalId,
          validationErrors:
            error instanceof ZodError ? error.issues : undefined,
        },
        { id: goalId },
      );
    }
  }

  private selectDeletionImpact(goalId: string) {
    const newestFirst = { ascending: false };
    return this.supabaseProvider.client
      .from('savings_goal')
      .select(DELETION_IMPACT_COLUMNS)
      .eq('id', goalId)
      .eq('user_id', this.supabaseProvider.user.id)
      .order('template(templateName)', { referencedTable: 'templateLines' })
      .order('name', { referencedTable: 'templateLines' })
      .order('id', { referencedTable: 'templateLines' })
      .order('name', { referencedTable: 'lines' })
      .order('id', { referencedTable: 'lines' })
      .order('transaction_date', {
        ...newestFirst,
        referencedTable: 'lines.transactions',
      })
      .order('id', { referencedTable: 'lines.transactions' })
      .order('transaction_date', {
        ...newestFirst,
        referencedTable: 'withdrawals',
      })
      .order('id', { referencedTable: 'withdrawals' });
  }

  /** Returns the budgets whose lines or movements went, each once. */
  async applyDeletion(
    goalId: string,
    command: SavingsGoalDeletionCommand,
  ): Promise<string[]> {
    const { data, error } = await this.supabaseProvider.client.rpc(
      'apply_savings_goal_deletion',
      {
        p_goal_id: goalId,
        p_mode: command.mode,
        p_revision: command.revision,
      },
    );

    if (error || !Array.isArray(data)) {
      throw this.rpcFailure('applySavingsGoalDeletion', error, goalId);
    }

    return [...new Set(data.map((row) => row.budget_id))];
  }

  /** Throws SAVINGS_GOAL_NOT_FOUND for a missing or foreign goal. */
  async findLedger(id: string): Promise<SavingsGoalLedger> {
    const answer = await this.selectLedgers().eq('id', id).maybeSingle();
    const row = requireRow(answer, id, {
      failed: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
      missing: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
      operation: 'getSavingsGoalLedger',
    });

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    await this.completeGoal(row);
    return this.toLedger(row, dek);
  }

  /** The ledger of every goal of the user, newest goal first. */
  async findLedgers(): Promise<SavingsGoalLedger[]> {
    const { data, error } = await this.selectLedgers().order('created_at', {
      ascending: false,
    });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED, error, {
        operation: 'listSavingsGoalLedgers',
      });
    }

    if (!data.length) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    for (const row of data) await this.completeGoal(row);
    return data.map((row) => this.toLedger(row, dek));
  }

  private selectLedgers() {
    return this.supabaseProvider.client
      .from('savings_goal')
      .select(LEDGER_COLUMNS)
      .eq('user_id', this.supabaseProvider.user.id)
      .eq('lines.kind', 'saving')
      .eq('planned_withdrawals.kind', 'income')
      .order('id', { referencedTable: 'lines' })
      .order('id', { referencedTable: 'lines.transactions' })
      .order('id', { referencedTable: 'withdrawals' })
      .order('id', { referencedTable: 'planned_withdrawals' })
      .order('id', { referencedTable: 'plan_withdrawals' });
  }

  // PostgREST caps each relation, so any extra pages must match the first balance revision.
  private async completeGoal(
    row: LedgerRow | DeletionImpactRow,
  ): Promise<void> {
    const groups = (
      goal: LedgerRow | DeletionImpactRow,
    ): Record<string, unknown[]> => ({
      lines: goal.lines,
      withdrawals: goal.withdrawals,
      ...('templateLines' in goal
        ? { templateLines: goal.templateLines }
        : {
            planned_withdrawals: goal.planned_withdrawals,
            plan_withdrawals: goal.plan_withdrawals,
          }),
    });
    const complete = async (
      referencedTable: string,
      rows: unknown[],
      lineId?: string,
    ) => {
      let size: number;
      do {
        const query =
          'templateLines' in row
            ? this.selectDeletionImpact(row.id)
            : this.selectLedgers().eq('id', row.id);
        if (lineId) query.eq('lines.id', lineId);
        const { data, error } = await query
          .range(rows.length, rows.length + POSTGREST_PAGE_SIZE - 1, {
            referencedTable,
          })
          .maybeSingle();
        const next =
          data &&
          (lineId
            ? data.lines[0]?.transactions
            : groups(data)[referencedTable]);
        if (error || !next || data.balance_revision !== row.balance_revision) {
          throw queryFailed(
            ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
            error,
            {
              operation: 'completeSavingsGoal',
              entityId: row.id,
            },
          );
        }
        rows.push(...next);
        size = next.length;
      } while (size === POSTGREST_PAGE_SIZE);
    };
    for (const [name, rows] of Object.entries(groups(row))) {
      if (rows.length === POSTGREST_PAGE_SIZE) await complete(name, rows);
    }
    for (const line of row.lines) {
      if (line.transactions.length === POSTGREST_PAGE_SIZE) {
        await complete(
          'lines.transactions',
          line.transactions,
          'lineId' in line ? line.lineId : line.id,
        );
      }
    }
  }

  private toLedger(row: LedgerRow, dek: Buffer): SavingsGoalLedger {
    const decrypt = (amount: string | null) => {
      // The balance authorizes withdrawals: a missing amount must not count as 0.
      if (amount === null) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
          undefined,
          {
            operation: 'getSavingsGoalLedger',
            entityId: row.id,
            reason: 'a row without an amount',
          },
        );
      }
      return this.encryption.tryDecryptAmount(amount, dek, 0);
    };
    return {
      goal: this.toEntity(row, dek),
      balanceRevision: row.balance_revision,
      lines: row.lines.map((line) => ({
        id: line.id,
        amount: decrypt(line.amount),
        kind: line.kind,
        checkedAt: line.checked_at,
        isManuallyAdjusted: line.is_manually_adjusted,
        ...line.monthly_budget,
      })),
      transactions: row.lines.flatMap((line) =>
        line.transactions.map((transaction) => ({
          budgetLineId: line.id,
          amount: decrypt(transaction.amount),
          kind: transaction.kind,
          checkedAt: transaction.checked_at,
        })),
      ),
      withdrawals: row.withdrawals.map((withdrawal) => ({
        transactionId: withdrawal.id,
        budgetId: withdrawal.budget_id,
        budgetLineId: withdrawal.budget_line_id,
        name: withdrawal.name,
        transactionDate: withdrawal.transaction_date,
        amount: decrypt(withdrawal.amount),
        checkedAt: withdrawal.checked_at,
        ...withdrawal.monthly_budget,
      })),
      plannedWithdrawals: row.planned_withdrawals.map((line) => ({
        id: line.id,
        budgetId: line.budget_id,
        name: line.name,
        amount: decrypt(line.amount),
        ...line.monthly_budget,
        origin: line.is_savings_goal_plan_adjustment
          ? 'plan_linked'
          : undefined,
      })),
      planWithdrawals: row.plan_withdrawals.map((withdrawal) => ({
        id: withdrawal.id,
        amount: decrypt(withdrawal.amount),
        month: withdrawal.month,
        year: withdrawal.year,
        origin: 'plan',
      })),
    };
  }

  /**
   * One contribution per linked prévision Épargne, oldest month first,
   * with its movements, newest first. Throws SAVINGS_GOAL_NOT_FOUND for a missing
   * or foreign goal.
   */
  async findContributions(goalId: string): Promise<SavingsGoalContribution[]> {
    const answer = await this.supabaseProvider.client
      .from('savings_goal')
      .select(CONTRIBUTION_COLUMNS)
      .eq('id', goalId)
      .eq('user_id', this.supabaseProvider.user.id)
      .eq('lines.kind', 'saving')
      .order('transaction_date', {
        ascending: false,
        referencedTable: 'lines.transactions',
      })
      .maybeSingle();
    const row = requireRow(answer, goalId, {
      failed: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED,
      missing: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
      operation: 'findSavingsGoalContributions',
    });

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return row.lines
      .map((line) => ({
        lineId: line.id,
        name: line.name,
        amount: this.encryption.tryDecryptAmount(line.amount, dek, 0),
        checkedAt: line.checked_at,
        budgetMonth: line.monthly_budget.month,
        budgetYear: line.monthly_budget.year,
        transactions: line.transactions.map((transaction) =>
          toTransaction(
            this.encryption.decryptRowAmountFields(transaction, dek),
          ),
        ),
      }))
      .sort(
        (a, b) => a.budgetYear - b.budgetYear || a.budgetMonth - b.budgetMonth,
      );
  }

  /** Périodes possédant déjà un budget pour l'utilisateur authentifié. */
  async findMaterializedPeriods(): Promise<BudgetPeriod[]> {
    const { data, error } = await this.supabaseProvider.client
      .from('monthly_budget')
      .select('month, year')
      .eq('user_id', this.supabaseProvider.user.id);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED, error, {
        operation: 'findSavingsGoalMaterializedPeriods',
      });
    }

    return data ?? [];
  }

  /**
   * Applique un plan simulé via la RPC atomique `apply_savings_goal_plan_with_destinations`.
   * Chiffre chaque montant, écrit les prévisions liées non pointées du cycle
   * courant ou futur (`is_manually_adjusted = true`). Tout écart de garde
   * → RAISE → rollback total (rien de partiel). Le
   * repo possède le chiffrement + le mapping des erreurs P0001.
   *
   * `expectedRevision` est obligatoire : la RPC la compare sous le verrou de
   * l'objectif, donc l'omettre appliquerait un plan calculé sur un solde déjà
   * périmé.
   */
  async applyPlan(
    goalId: string,
    monthAdjustments: SavingsGoalPlanMonthAdjustment[],
    minPeriodIndex: number,
    planWithdrawalAdjustments: SavingsGoalPlanWithdrawalAdjustment[],
    expectedRevision: number,
  ): Promise<SavingsGoalPlanApplyResult> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    const encryptionKey = await this.encryption.ensureDekFor(user);
    const lineUpdates = monthAdjustments.map(({ budgetLineId, amount }) => ({
      budget_line_id: budgetLineId,
      amount: this.encryption.encryptAmount(amount, encryptionKey),
    }));
    const planWithdrawalUpdates = planWithdrawalAdjustments.map(
      ({ month, year, amount, destination }) => ({
        month,
        year,
        amount:
          amount === 0
            ? null
            : this.encryption.encryptAmount(-amount, encryptionKey),
        destination: destination ?? 'goal_only',
      }),
    );
    const linePayload = parseRpcPayload(
      applySavingsGoalPlanLineListSchema,
      lineUpdates,
      ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_APPLY_FAILED,
      { operation: 'applySavingsGoalPlan' },
    );
    const planWithdrawalPayload = parseRpcPayload(
      applySavingsGoalPlanWithdrawalListSchema,
      planWithdrawalUpdates,
      ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_APPLY_FAILED,
      { operation: 'applySavingsGoalPlan.withdrawalPayload' },
    );

    const { data, error } = await supabase.rpc(
      'apply_savings_goal_plan_with_destinations',
      {
        p_goal_id: goalId,
        p_min_period_index: minPeriodIndex,
        p_line_updates: linePayload as never,
        p_plan_withdrawals: planWithdrawalPayload as never,
        p_expected_revision: expectedRevision,
      },
    );

    const rpcResult = data as unknown as {
      updated_lines: Tables<'budget_line'>[];
      touched_budget_ids: string[];
    } | null;
    if (
      error ||
      !Array.isArray(rpcResult?.updated_lines) ||
      !Array.isArray(rpcResult.touched_budget_ids)
    ) {
      throw this.rpcFailure('applySavingsGoalPlan', error, goalId);
    }
    const dek = await this.encryption.getDekFor(user);
    return {
      updatedLines: rpcResult.updated_lines.map((row) =>
        this.toPlanLine(row, dek),
      ),
      touchedBudgetIds: [...new Set(rpcResult.touched_budget_ids)],
    };
  }

  /**
   * Releases the listed future lines of a goal that stops. One line
   * that is checked, adjusted by hand, past or not linked refuses them all.
   */
  async applyGenerationStop(
    goalId: string,
    mode: SavingsGoalGenerationStop['mode'],
    budgetLineIds: string[],
    minPeriodIndex: number,
  ): Promise<SavingsGoalGenerationStopResult> {
    const released = await this.releaseLines(
      'applySavingsGoalGenerationStop',
      goalId,
      {
        p_mode: mode,
        p_budget_line_ids: budgetLineIds,
        p_min_period_index: minPeriodIndex,
      },
    );
    return {
      affectedLineIds: released.affected_line_ids,
      touchedBudgetIds: released.touched_budget_ids,
    };
  }

  /** Moves the date forward and releases every future line left after it. */
  async reconcileTargetDate(
    goalId: string,
    command: SavingsGoalTargetDateReconciliationCommand,
  ): Promise<SavingsGoalTargetDateReconciliationResult> {
    const user = this.supabaseProvider.user;
    const encryptionKey = await this.encryption.ensureDekFor(user);
    const patchPayload = parseRpcPayload(
      reconcileSavingsGoalTargetDatePatchSchema,
      this.toUpdateRow(command.patch, encryptionKey),
      ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_FAILED,
      { operation: 'reconcileSavingsGoalTargetDate.payload' },
    );
    const released = await this.releaseLines(
      'reconcileSavingsGoalTargetDate',
      goalId,
      {
        p_mode: command.reconciliation.mode,
        p_budget_line_ids: command.reconciliation.budgetLineIds,
        p_min_period_index: command.minPeriodIndex,
        p_expected_target_date: command.expectedTargetDate,
        p_goal_patch: patchPayload,
      },
    );
    const dek = await this.encryption.getDekFor(user);
    return {
      goal: this.toEntity(released.goal, dek),
      touchedBudgetIds: released.touched_budget_ids,
    };
  }

  private async releaseLines(
    operation: keyof typeof RPC_FAILURES,
    goalId: string,
    args: Omit<
      Database['public']['Functions']['release_savings_goal_lines']['Args'],
      'p_goal_id'
    >,
  ) {
    const { data, error } = await this.supabaseProvider.client.rpc(
      'release_savings_goal_lines',
      { p_goal_id: goalId, ...args },
    );
    const released = data as unknown as {
      goal: SavingsGoalRow;
      affected_line_ids: string[];
      touched_budget_ids: string[];
    } | null;
    if (
      error ||
      !released?.goal ||
      !Array.isArray(released.affected_line_ids) ||
      !Array.isArray(released.touched_budget_ids)
    ) {
      throw this.rpcFailure(operation, error, goalId);
    }
    return released;
  }

  private rpcFailure(
    operation: keyof typeof RPC_FAILURES,
    error: PostgrestError | null,
    goalId: string,
  ): BusinessException {
    const { concurrent, raised, fallback }: RpcFailures =
      RPC_FAILURES[operation];
    const context = { operation, savingsGoalId: goalId };
    // These RPCs take the goal lock first and the linked lines second, while any
    // ordinary line or transaction write takes its own row first and reaches the
    // goal through the balance-revision triggers. The two orders can meet, and
    // PostgreSQL then rolls one side back whole: the caller
    // reissues the same request.
    if (isRetryableTransactionConflict(error)) {
      return concurrent
        ? queryFailed(concurrent, error, context)
        : queryFailed(
            ERROR_DEFINITIONS.CONCURRENT_MODIFICATION,
            error,
            context,
            { resource: 'savings_goal' },
          );
    }
    if (isSavingsGoalLinkDenied(error)) {
      return queryFailed(
        ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
        error,
        context,
      );
    }
    const refusal = Object.keys(raised).find((message) =>
      error?.message?.includes(message),
    );
    return queryFailed(refusal ? raised[refusal] : fallback, error, context);
  }

  /** This route has always answered null FX fields and no savings source key. */
  private toPlanLine(row: BudgetLineRow, dek: Buffer): BudgetLine {
    const {
      sourceSavingsGoalId: _sourceSavingsGoalId,
      sourceSavingsGoalName: _sourceSavingsGoalName,
      ...line
    } = toBudgetLineWithoutTags(
      this.encryption.decryptRowAmountFields(row, dek),
    );
    return { ...line, ...fxOrNull(line) };
  }

  private toDeletionImpact(
    row: DeletionImpactRow,
    dek: Buffer,
  ): SavingsGoalDeletionImpact {
    const decrypt = <T extends { amount: string | null }>(row: T) => ({
      ...row,
      amount: this.encryption.tryDecryptAmount(row.amount, dek, 0),
    });
    const templateLines = row.templateLines.map((line) => ({
      ...decrypt(line),
      ...line.template,
    }));
    const budgetLines = row.lines.map((line) => ({
      ...decrypt(line),
      // A separated line frees no disponible when it is deleted.
      separated: line.account?.separated ?? false,
      transactions: line.transactions.map((transaction) => ({
        ...decrypt(transaction),
        originalAmount: this.encryption.tryDecryptAmount(
          transaction.originalAmount,
          dek,
          null,
        ),
        originalCurrency: parseCurrency(transaction.originalCurrency) ?? null,
        targetCurrency: parseCurrency(transaction.targetCurrency) ?? null,
        // L'aperçu de suppression ne projette que les transactions ALLOUÉES aux
        // prévisions liées ; les retraits voyagent dans leur propre tableau, avec
        // leur propre forme. Aucune de ces lignes ne porte donc d'origine.
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
        tagIds: [],
      })),
    }));
    const months = new Map(
      row.lines.map(({ monthly_budget: month }) => [month.budgetId, month]),
    );
    const budgets = [...months.values()]
      .sort((a, b) => periodIndex(a) - periodIndex(b))
      .map((month) => ({
        ...month,
        lines: budgetLines.filter(
          (line) => line.monthly_budget.budgetId === month.budgetId,
        ),
      }));
    const withdrawals = row.withdrawals.map(decrypt);
    const transactions = budgetLines.flatMap((line) => line.transactions);

    return savingsGoalDeletionImpactSchema.parse({
      goalId: row.id,
      summary: {
        templateLineCount: templateLines.length,
        templateLineTotal: sumAmounts(templateLines),
        budgetCount: budgets.length,
        budgetLineCount: budgetLines.length,
        budgetLineTotal: sumAmounts(budgetLines),
        transactionCount: transactions.length,
        transactionTotal: sumAmounts(transactions),
        withdrawalCount: withdrawals.length,
        withdrawalTotal: sumAmounts(withdrawals),
      },
      templateLines,
      budgets,
      withdrawals,
      revision: {
        templateLines: toRevision(
          templateLines.map((line) => ({ ...line, id: line.lineId })),
        ),
        budgetLines: toRevision(
          budgetLines.map((line) => ({ ...line, id: line.lineId })),
        ),
        transactions: toRevision(transactions),
      },
    });
  }

  private toEntity(row: SavingsGoalRow, dek: Buffer): SavingsGoal {
    return {
      id: row.id,
      userId: row.user_id,
      name: row.name,
      startDate: row.start_date,
      targetAmount: row.target_amount
        ? this.encryption.tryDecryptAmount(row.target_amount, dek, 0)
        : null,
      targetDate: row.target_date,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      originalTargetAmount:
        this.encryption.tryDecryptAmount(
          row.original_target_amount,
          dek,
          null,
        ) ?? undefined,
      originalCurrency: parseCurrency(row.original_currency),
      targetCurrency: parseCurrency(row.target_currency),
      exchangeRate: row.exchange_rate ?? undefined,
      initialAmount: this.encryption.tryDecryptAmount(
        row.initial_amount,
        dek,
        null,
      ),
    };
  }

  private toInsertRow(
    input: SavingsGoalCreateInput,
    userId: string,
    dek: Buffer,
  ): SavingsGoalInsert {
    return {
      user_id: userId,
      name: input.name,
      start_date: input.startDate ?? null,
      target_date: input.targetDate ?? null,
      status: input.status,
      original_currency: input.originalCurrency,
      target_currency: input.targetCurrency,
      exchange_rate: input.exchangeRate,
      ...encryptAmounts(
        this.encryption,
        {
          target_amount: input.targetAmount ?? null,
          original_target_amount: input.originalTargetAmount ?? null,
          initial_amount: input.initialAmount ?? null,
        },
        dek,
      ),
    };
  }

  private toUpdateRow(
    patch: SavingsGoalUpdatePatch,
    dek: Buffer,
  ): Partial<SavingsGoalInsert> {
    // A goal without a target keeps no trace of the currency it was typed in.
    const fx =
      patch.targetAmount === null
        ? {
            originalTargetAmount: null,
            originalCurrency: null,
            targetCurrency: null,
            exchangeRate: null,
          }
        : patch;
    return {
      ...definedOnly({
        name: patch.name,
        start_date: patch.startDate,
        target_date: patch.targetDate,
        status: patch.status,
        original_currency: fx.originalCurrency,
        target_currency: fx.targetCurrency,
        exchange_rate: fx.exchangeRate,
      }),
      ...encryptAmounts(
        this.encryption,
        {
          target_amount: patch.targetAmount,
          original_target_amount: fx.originalTargetAmount,
          initial_amount: patch.initialAmount,
        },
        dek,
      ),
    };
  }
}

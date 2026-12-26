import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import { BusinessException } from '@common/exceptions/business.exception';
import { parseRpcPayload } from '@common/utils/rpc-payload';
import {
  queryFailed,
  type LoggingContext,
} from '@common/exceptions/query-failed';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import {
  fetchAllPages,
  fetchRowsByParentIds,
  POSTGREST_PAGE_SIZE,
} from '@common/utils/postgrest-pagination';
import { toBudgetLine, toTransaction } from '@common/utils/row-decoders';
import {
  fetchSideAccounts,
  type NamedSideAccount,
} from '@common/utils/side-accounts';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import {
  periodIndex,
  savingsGoalPeriods,
  separatedAccountIds,
  splitBySide,
  type BudgetPeriod,
} from 'pulpe-shared';
import type {
  Budget,
  BudgetLineRow,
  BudgetRow,
  BudgetWithRelations,
  TransactionRow,
  GenerateBudgetsAtomicallyResult,
  MaterializedBudgetPeriod,
  MonthFilter,
  MonthMovements,
} from '../../domain/budget.entity';
import { computeTargetMonths } from '../../domain/budget.formulas';
import type {
  HistoryLine,
  HistoryTransaction,
} from '../../domain/drift-history';
import type { BudgetDeletionLinkRows } from '../../domain/budget-deletion';
import {
  createBudgetsFromTemplateResponseSchema,
  createMissingBudgetsFromTemplateResponseSchema,
  extractCreatedBudgetIds,
} from '../../schemas/rpc-responses.schema';

// An account of 4 800 movements has 5 pages: read one after another, the budget
// list and the month details wait 5 times.
const PAGES_AT_ONCE = 4;

const INVALID_RPC_RESULT = { reason: 'Invalid result structure from RPC' };

interface ReadContext {
  errorDef: ErrorDefinition;
  operation: string;
}

type LinesAndTransactions = Pick<
  BudgetWithRelations,
  'budgetLines' | 'transactions'
>;

type EncryptedAmount<T> = Omit<T, 'amount'> & { amount: string | null };

/** A query on the months with one of their tables embedded as `rows`. */
interface MonthRowsQuery<T> extends PromiseLike<{
  data: { id: string; rows: T[] }[] | null;
  error: unknown;
}> {
  order(column: string, options: { referencedTable: string }): this;
  range(from: number, to: number, options: { referencedTable: string }): this;
}

@Injectable()
export class SupabaseBudgetRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  async hasAnyBudget(): Promise<boolean> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('monthly_budget')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED, error, {
        operation: 'hasBudgets',
      });
    }

    return data !== null;
  }

  /** The months of the session user, newest first. */
  async fetchBudgets(filter: MonthFilter = {}): Promise<Budget[]> {
    const rows = await this.#readMonths(
      filter,
      (months) => this.#selectMonths('*', months),
      {
        errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
        operation: 'fetchBudgets',
      },
    );
    if (rows.length === 0) return [];
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return rows.map((row) => this.toEntity(row, dek));
  }

  async fetchBudgetById(id: string, userId: string): Promise<Budget> {
    const supabase = this.supabaseProvider.client;
    const { data, error } = await supabase
      .from('monthly_budget')
      .select('*')
      .eq('id', id)
      // Explicit ownership filter on top of RLS — defense-in-depth + optimizer
      // hint (see .claude/rules/.../supabase.md).
      .eq('user_id', userId)
      .single();

    if (error || !data) {
      throw this.budgetReadError(error, id, {
        operation: 'getBudget',
        entityId: id,
      });
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return this.toEntity(data, dek);
  }

  async deleteBudget(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase
      .from('monthly_budget')
      .delete()
      .eq('id', id);

    if (error) {
      // Deletes never return PGRST116 (no `.single()`), so any error here is an
      // infra failure — budgetReadError routes it to BUDGET_FETCH_FAILED, never
      // a lying 404. Deleting an absent row is a no-op success (0 rows, no error).
      throw this.budgetReadError(error, id, {
        operation: 'deleteBudget',
        entityId: id,
      });
    }
  }

  async deleteBudgetsByIds(ids: string[]): Promise<boolean> {
    const supabase = this.supabaseProvider.client;
    const { error } = await supabase
      .from('monthly_budget')
      .delete()
      .in('id', ids);
    return !error;
  }

  /**
   * Returns the user's already-budgeted periods among `targetMonths` as a
   * `periodKey → budgetId` map (`"3/2026" → uuid`). Existence-only callers use
   * `.has(key)`; spread provisioning reads `.get(key)` to avoid an extra
   * per-period id lookup.
   */
  async getExistingPeriods(
    userId: string,
    targetMonths: { month: number; year: number }[],
  ): Promise<Map<string, string>> {
    if (targetMonths.length === 0) return new Map();

    const supabase = this.supabaseProvider.client;
    const periodFilters = targetMonths
      .map((t) => `and(month.eq.${t.month},year.eq.${t.year})`)
      .join(',');

    const { data, error } = await supabase
      .from('monthly_budget')
      .select('id, month, year')
      .eq('user_id', userId)
      .or(periodFilters);

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED, error, {
        operation: 'getExistingPeriods',
      });
    }

    // periodKey → budgetId, so callers needing the id (spread provisioning) skip
    // a per-period follow-up query; existence-only callers use `.has()` as before.
    return new Map(
      (data ?? []).map(
        (row: {
          id: string;
          month: number;
          year: number;
        }): [string, string] => [`${row.month}/${row.year}`, row.id],
      ),
    );
  }

  async fetchBudgetData(budgetId: string): Promise<BudgetWithRelations> {
    const supabase = this.supabaseProvider.client;
    const [budgetResult, movements, accounts] = await Promise.all([
      supabase.from('monthly_budget').select('*').eq('id', budgetId).single(),
      this.fetchLinesAndTransactions([budgetId]),
      this.fetchSideAccounts('fetchBudgetData'),
    ]);

    if (budgetResult.error || !budgetResult.data) {
      throw this.budgetReadError(budgetResult.error, budgetId, {
        operation: 'fetchBudget',
        entityId: budgetId,
      });
    }

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      budget: this.toEntity(budgetResult.data, dek),
      ...movements,
      accounts,
    };
  }

  /** Every prévision and movement of these budgets, both sides, newest first. */
  async fetchLinesAndTransactions(
    budgetIds: string[],
  ): Promise<LinesAndTransactions> {
    const supabase = this.supabaseProvider.client;
    const [lines, transactions] = await Promise.all([
      this.readPagedRows(
        budgetIds,
        (ids, from, to) =>
          supabase
            .from('budget_line')
            .select('*, budget_line_tag(tag_id)')
            .in('budget_id', ids)
            // `created_at` alone does not order these. Instantiating a budget
            // from a template inserts every line in one statement, so they share
            // a timestamp to the microsecond and Postgres falls back to physical
            // heap order — which an UPDATE moves. Checking a line therefore
            // reshuffled the list around it, and undoing the check did not put
            // the line back where it was. `id` is arbitrary; being stable is the
            // whole job — and paging needs that total order to not skip a row.
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        {
          errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
          operation: 'fetchBudgetLines',
        },
      ),
      this.readPagedRows(
        budgetIds,
        (ids, from, to) =>
          supabase
            .from('transaction')
            .select('*, transaction_tag(tag_id)')
            .in('budget_id', ids)
            .order('transaction_date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        {
          errorDef: ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
          operation: 'fetchTransactions',
        },
      ),
    ]);
    return this.#toLinesAndTransactions(lines, transactions);
  }

  /**
   * The prévisions on `separatedIds` in these budgets, the reals attached to
   * them, and the free movements on those accounts, decrypted (PUL-391).
   */
  async fetchSeparatedMovements(
    budgetIds: string[],
    separatedIds: string[],
  ): Promise<LinesAndTransactions> {
    const supabase = this.supabaseProvider.client;
    const lineContext = {
      errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
      operation: 'fetchSeparatedMovements',
    };
    const movementContext = {
      ...lineContext,
      errorDef: ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
    };
    const lines = await this.readPagedRows(
      budgetIds,
      (ids, from, to) =>
        supabase
          .from('budget_line')
          .select('*, budget_line_tag(tag_id)')
          .in('budget_id', ids)
          .in('account_id', separatedIds)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      lineContext,
    );
    // A real follows its prévision's side, whatever account it stores.
    const [reals, freeMovements] = await Promise.all([
      this.readPagedRows(
        lines.map((line) => line.id),
        (ids, from, to) =>
          supabase
            .from('transaction')
            .select('*, transaction_tag(tag_id)')
            .in('budget_line_id', ids)
            .order('transaction_date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        movementContext,
      ),
      this.readPagedRows(
        budgetIds,
        (ids, from, to) =>
          supabase
            .from('transaction')
            .select('*, transaction_tag(tag_id)')
            .in('budget_id', ids)
            .in('account_id', separatedIds)
            .is('budget_line_id', null)
            .is('checked_at', null)
            .order('transaction_date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to),
        movementContext,
      ),
    ]);

    return this.#toLinesAndTransactions(lines, [...reals, ...freeMovements]);
  }

  async #toLinesAndTransactions(
    lines: (BudgetLineRow & { budget_line_tag: { tag_id: string }[] })[],
    transactions: (TransactionRow & {
      transaction_tag: { tag_id: string }[];
    })[],
  ): Promise<LinesAndTransactions> {
    if (lines.length + transactions.length === 0) {
      return { budgetLines: [], transactions: [] };
    }
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return {
      budgetLines: lines.map((row) =>
        toBudgetLine(this.encryption.decryptRowAmountFields(row, dek)),
      ),
      transactions: transactions.map((row) =>
        toTransaction(this.encryption.decryptRowAmountFields(row, dek)),
      ),
    };
  }

  /**
   * What counts in the totals of these months, by month id: the movements of a
   * separated account are left out before anything is decrypted. An amount that
   * cannot be decrypted counts 0 and is flagged, so a total computed from it is
   * never stored.
   */
  async fetchMonthMovements(
    filter: MonthFilter = {},
    sideAccounts?: readonly NamedSideAccount[],
  ): Promise<Map<string, MonthMovements>> {
    if (filter.ids?.length === 0) return new Map();
    const [linesByMonth, transactionsByMonth, accounts] = await Promise.all([
      this.#readRowsByMonth(
        filter,
        (months) =>
          this.#selectMonths(
            'id, rows:budget_line!budget_line_budget_id_fkey(id, kind, amount, name, recurrence, accountId:account_id, checkedAt:checked_at, templateLineId:template_line_id)',
            months,
          ),
        {
          errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
          operation: 'fetchMonthMovements',
        },
      ),
      this.#readRowsByMonth(
        filter,
        (months) =>
          this.#selectMonths(
            'id, rows:transaction!transaction_budget_id_fkey(kind, amount, accountId:account_id, budgetLineId:budget_line_id, transactionDate:transaction_date)',
            months,
          ),
        {
          errorDef: ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
          operation: 'fetchMonthMovements',
        },
      ),
      sideAccounts ?? this.fetchSideAccounts('fetchMonthMovements'),
    ]);
    if (linesByMonth.size === 0) return new Map();

    const separatedIds = separatedAccountIds(accounts);
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return new Map(
      [...linesByMonth].map(([budgetId, lines]) => {
        const { budget } = splitBySide(
          lines,
          transactionsByMonth.get(budgetId) ?? [],
          separatedIds,
        );
        return [budgetId, this.#decryptMovements(budget, dek)];
      }),
    );
  }

  #decryptMovements(
    budget: {
      budgetLines: EncryptedAmount<HistoryLine>[];
      transactions: EncryptedAmount<HistoryTransaction>[];
    },
    dek: Buffer,
  ): MonthMovements {
    let hasUnreadableAmount = false;
    const decrypt = (ciphertext: string | null): number => {
      if (!ciphertext) return 0;
      const amount = this.encryption.tryDecryptAmount(ciphertext, dek, null);
      if (amount === null) hasUnreadableAmount = true;
      return amount ?? 0;
    };
    const budgetLines = budget.budgetLines.map((row) => ({
      ...row,
      amount: decrypt(row.amount),
    }));
    const transactions = budget.transactions.map((row) => ({
      ...row,
      amount: decrypt(row.amount),
    }));
    return { budgetLines, transactions, hasUnreadableAmount };
  }

  #selectMonths<const Columns extends string>(
    columns: Columns,
    { ids, year, limit, offset = 0 }: MonthFilter,
  ) {
    let query = this.supabaseProvider.client
      .from('monthly_budget')
      .select(columns)
      // Explicit ownership filter on top of RLS, as in `fetchBudgetById`.
      .eq('user_id', this.supabaseProvider.user.id)
      .order('year', { ascending: false })
      .order('month', { ascending: false });
    if (ids) query = query.in('id', ids);
    if (year) query = query.eq('year', year);
    if (limit !== undefined) query = query.range(offset, offset + limit - 1);
    return query;
  }

  /** One query, or one per chunk of ids. */
  async #readMonths<T>(
    filter: MonthFilter,
    select: (
      filter: MonthFilter,
    ) => PromiseLike<{ data: T[] | null; error: unknown }>,
    context: ReadContext,
  ): Promise<T[]> {
    try {
      return await (filter.ids
        ? fetchRowsByParentIds([...filter.ids], (ids) => select({ ids }))
        : fetchAllPages(() => select(filter)));
    } catch (error) {
      throw queryFailed(context.errorDef, error, {
        operation: context.operation,
      });
    }
  }

  /**
   * The rows of a table embedded as `rows` in its months: one request where the
   * flat table needs one page after another. PostgREST cuts an embedded table at
   * `max_rows` too, per month and in silence, so a month that reaches it is read
   * again page by page.
   */
  async #readRowsByMonth<T>(
    filter: MonthFilter,
    select: (filter: MonthFilter) => MonthRowsQuery<T>,
    context: ReadContext,
  ): Promise<Map<string, T[]>> {
    const embedded = { referencedTable: 'rows' };
    const page = (months: MonthFilter, from: number, to: number) =>
      select(months).order('id', embedded).range(from, to, embedded);

    const months = await this.#readMonths(
      filter,
      (months) => page(months, 0, POSTGREST_PAGE_SIZE - 1),
      context,
    );
    const complete = async (id: string, rows: T[]): Promise<T[]> =>
      rows.length < POSTGREST_PAGE_SIZE
        ? rows
        : this.readPagedRows(
            [id],
            async (ids, from, to) => {
              const { data, error } = await page({ ids }, from, to);
              return { data: data && (data[0]?.rows ?? []), error };
            },
            context,
          );
    return new Map(
      await Promise.all(
        months.map(
          async ({ id, rows }) => [id, await complete(id, rows)] as const,
        ),
      ),
    );
  }

  /**
   * Link columns of one month's forecasts and movements, for the deletion
   * impact. Read through the user-scoped client, so RLS still applies.
   */
  async fetchDeletionLinkRows(
    budgetId: string,
  ): Promise<BudgetDeletionLinkRows> {
    const supabase = this.supabaseProvider.client;
    const [lines, movements] = await Promise.all([
      this.readPagedRows(
        [budgetId],
        (ids, from, to) =>
          supabase
            .from('budget_line')
            .select(
              'id, spread_group_id, savings_goal_id, savings_withdrawal_group_id, source_savings_goal_id',
            )
            .in('budget_id', ids)
            .order('id', { ascending: true })
            .range(from, to),
        {
          errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
          operation: 'fetchDeletionLinkRows',
        },
      ),
      this.readPagedRows(
        [budgetId],
        (ids, from, to) =>
          supabase
            .from('transaction')
            .select('budget_line_id, source_savings_goal_id')
            .in('budget_id', ids)
            .order('id', { ascending: true })
            .range(from, to),
        {
          errorDef: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
          operation: 'fetchDeletionLinkRows',
        },
      ),
    ]);

    return this.#toDeletionLinkRows(lines, movements);
  }

  /**
   * Creates one budget per period from the template (non-consecutive periods
   * allowed), in order, and returns them decrypted. All periods are created
   * or none is.
   */
  async createBudgetsFromTemplate(input: {
    userId: string;
    templateId: string;
    periods: (BudgetPeriod & { description: string })[];
  }): Promise<Budget[]> {
    if (input.periods.length === 0) return [];

    const { data, error } = await this.#callCreateBudgets(input);

    if (error) {
      throw error;
    }

    const { budgets } = parseRpcPayload(
      createBudgetsFromTemplateResponseSchema,
      data,
      ERROR_DEFINITIONS.BUDGET_CREATE_FAILED,
      { operation: 'createBudgetsFromTemplate' },
      INVALID_RPC_RESULT,
    );
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return budgets.map((budget) => this.toEntity(budget as BudgetRow, dek));
  }

  async generateBudgetsFromTemplateAtomically(input: {
    userId: string;
    templateId: string;
    startMonth: number;
    startYear: number;
    count: number;
  }): Promise<GenerateBudgetsAtomicallyResult> {
    const { data, error } = await this.#callCreateBudgets({
      userId: input.userId,
      templateId: input.templateId,
      periods: computeTargetMonths(
        input.startMonth,
        input.startYear,
        input.count,
      ).map(({ month, year }) => ({
        month,
        year,
        description: `Budget ${month}/${year}`,
      })),
      skipExisting: true,
    });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_GENERATE_FAILED, error, {
        operation: 'generateBudgetsFromTemplateAtomically',
      });
    }

    const createdBudgetIds = extractCreatedBudgetIds(data);
    const result = parseRpcPayload(
      createMissingBudgetsFromTemplateResponseSchema,
      data,
      ERROR_DEFINITIONS.BUDGET_GENERATE_FAILED,
      {
        operation: 'generateBudgetsFromTemplateAtomically',
        createdBudgetIds,
      },
      INVALID_RPC_RESULT,
    );
    return { createdBudgetIds, skippedMonths: result.skipped_months };
  }

  async #callCreateBudgets(input: {
    userId: string;
    templateId: string;
    periods: (BudgetPeriod & { description: string })[];
    skipExisting?: true;
  }) {
    return this.supabaseProvider.client.rpc('create_budgets_from_template', {
      p_user_id: input.userId,
      p_template_id: input.templateId,
      p_periods: input.periods.map(({ month, year, description }) => ({
        month,
        year,
        description,
      })),
      p_excluded_savings_goal_ids_by_period: await this.goalIdsExcludedByPeriod(
        input.periods,
      ),
      p_skip_existing: input.skipExisting,
    });
  }

  private async goalIdsExcludedByPeriod(
    periods: BudgetPeriod[],
  ): Promise<Record<string, string[]>> {
    const goals = await this.fetchGoalHorizons();
    const payDayOfMonth = this.supabaseProvider.user.payDayOfMonth ?? null;
    return Object.fromEntries(
      periods.map((period) => [
        `${period.month}/${period.year}`,
        goals
          .filter((goal) => this.isOutsideGoal(period, goal, payDayOfMonth))
          .map((goal) => goal.id),
      ]),
    );
  }

  async periodsOutsideInterval(
    goalIds: string[],
    periods: MaterializedBudgetPeriod[],
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    const uniqueGoalIds = [...new Set(goalIds)];
    if (uniqueGoalIds.length === 0 || periods.length === 0) return new Map();

    const goals = await this.fetchGoalHorizons(uniqueGoalIds);
    const payDayOfMonth = this.supabaseProvider.user.payDayOfMonth ?? null;

    return new Map(
      goals.map((goal) => [
        goal.id,
        periods
          .filter((period) => this.isOutsideGoal(period, goal, payDayOfMonth))
          .map((period) => period.id),
      ]),
    );
  }

  private isOutsideGoal(
    period: BudgetPeriod,
    goal: {
      created_at: string;
      start_date: string | null;
      target_date: string | null;
    },
    payDayOfMonth: number | null,
  ): boolean {
    const { first, target } = savingsGoalPeriods(
      {
        createdAt: goal.created_at,
        startDate: goal.start_date,
        targetDate: goal.target_date,
      },
      payDayOfMonth,
    );
    const index = periodIndex(period);
    return index < first || (target != null && target < index);
  }

  private async fetchGoalHorizons(goalIds?: string[]): Promise<
    {
      id: string;
      created_at: string;
      start_date: string | null;
      target_date: string | null;
    }[]
  > {
    const supabase = this.supabaseProvider.client;
    let query = supabase
      .from('savings_goal')
      .select('id, created_at, start_date, target_date')
      .eq('user_id', this.supabaseProvider.user.id);

    if (goalIds) {
      query = query.in('id', goalIds);
    }

    const { data, error } = await query;
    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.DATABASE_QUERY_FAILED,
        error,
        { operation: 'fetchGoalHorizons' },
        { operation: 'fetchGoalHorizons' },
      );
    }

    return data ?? [];
  }

  /**
   * Persist the recomputed ending balance. Accepts a plain number; repo encrypts
   * with the user's DEK before writing.
   */
  async persistEndingBalance(
    budgetId: string,
    endingBalance: number,
  ): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const dek = await this.encryption.ensureUserDEK(user.id, user.clientKey);
    const encryptedBalance = this.encryption.encryptAmount(endingBalance, dek);

    const { error } = await supabase
      .from('monthly_budget')
      .update({ ending_balance: encryptedBalance })
      .eq('id', budgetId);

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.BUDGET_UPDATE_FAILED,
        error,
        { operation: 'persistEndingBalance', entityId: budgetId },
        { budgetId },
      );
    }
  }

  /** The authenticated user's budget id for that period, or `null`. */
  async fetchBudgetIdByPeriod(
    month: number,
    year: number,
  ): Promise<string | null> {
    const supabase = this.supabaseProvider.client;
    const { data } = await supabase
      .from('monthly_budget')
      .select('id')
      .eq('month', month)
      .eq('year', year)
      .eq('user_id', this.supabaseProvider.user.id)
      .maybeSingle();

    return data?.id ?? null;
  }

  /**
   * PostgREST returns code `PGRST116` when a `.single()` matched zero rows — a
   * genuine 404. Any other error (statement timeout, PostgREST saturation,
   * permission) is an infra failure and must surface as 500, never a lying
   * "Budget not found". The original error rides the cause chain (not the
   * logging context) per "log or throw, not both".
   */
  private budgetReadError(
    error: { code?: string } | null | undefined,
    id: string,
    loggingContext: LoggingContext,
  ): BusinessException {
    if (error && error.code !== 'PGRST116') {
      return queryFailed(
        ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
        error,
        loggingContext,
      );
    }
    return new BusinessException(
      ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
      { id },
      loggingContext,
    );
  }

  private toEntity(row: BudgetRow, dek: Buffer): Budget {
    return {
      id: row.id,
      userId: row.user_id ?? undefined,
      templateId: row.template_id,
      month: row.month,
      year: row.year,
      description: row.description,
      endingBalance: row.ending_balance
        ? this.encryption.tryDecryptAmount(row.ending_balance, dek, 0)
        : undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  #toDeletionLinkRows(
    lines: Pick<
      BudgetLineRow,
      | 'id'
      | 'spread_group_id'
      | 'savings_goal_id'
      | 'savings_withdrawal_group_id'
      | 'source_savings_goal_id'
    >[],
    movements: Pick<
      TransactionRow,
      'budget_line_id' | 'source_savings_goal_id'
    >[],
  ): BudgetDeletionLinkRows {
    return {
      lines: lines.map((row) => ({
        id: row.id,
        spreadGroupId: row.spread_group_id,
        savingsGoalId: row.savings_goal_id,
        savingsWithdrawalGroupId: row.savings_withdrawal_group_id,
        sourceSavingsGoalId: row.source_savings_goal_id,
      })),
      movements: movements.map((row) => ({
        budgetLineId: row.budget_line_id,
        sourceSavingsGoalId: row.source_savings_goal_id,
      })),
    };
  }

  /** The caller's accounts, to tell which movements are on the budget side. */
  async fetchSideAccounts(operation: string): Promise<NamedSideAccount[]> {
    try {
      return await fetchSideAccounts(
        this.supabaseProvider.client,
        this.supabaseProvider.user.id,
      );
    } catch (cause) {
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_FETCH_FAILED, cause, {
        operation,
      });
    }
  }

  /**
   * Read every row of a set of parents, paged past PostgREST's `max_rows` cap, and
   * turn a failed page into the caller's business error. Never returns a partial
   * set: aggregating a truncated read is what let a wrong `remaining` reach the
   * budget list unnoticed.
   */
  private readPagedRows<T>(
    parentIds: string[],
    fetchPage: (
      ids: string[],
      from: number,
      to: number,
    ) => PromiseLike<{ data: T[] | null; error: unknown }>,
    context: ReadContext,
  ): Promise<T[]> {
    return fetchRowsByParentIds(parentIds, fetchPage, PAGES_AT_ONCE).catch(
      (error: unknown) => {
        throw queryFailed(context.errorDef, error, {
          operation: context.operation,
        });
      },
    );
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import type {
  DemoBudgetLineSeed,
  DemoBudgetSeed,
  DemoSavingsGoalSeed,
  DemoSeededBudget,
  DemoSeededBudgetLine,
  DemoSeededSavingsGoal,
  DemoSeededTemplate,
  DemoSeededTemplateLine,
  DemoTemplateLineSeed,
  DemoTemplateSeed,
  DemoTransactionSeed,
  DemoTemplateIds,
} from '../../domain/demo.entity';
import type { Tables, TablesInsert } from '../../../../types/database.types';
import {
  getHolidayMonthLines,
  getSavingsMonthLines,
  getStandardMonthLines,
  getVacationMonthLines,
} from './demo-template-specs';

type TemplateInsert = Omit<
  TablesInsert<'template'>,
  'id' | 'created_at' | 'updated_at'
>;
type TemplateLineInsert = Omit<
  TablesInsert<'template_line'>,
  'id' | 'created_at' | 'updated_at'
>;
type BudgetInsert = Omit<
  TablesInsert<'monthly_budget'>,
  'id' | 'created_at' | 'updated_at'
>;
type BudgetLineInsert = Omit<
  TablesInsert<'budget_line'>,
  'id' | 'created_at' | 'updated_at'
>;
type TransactionInsert = Omit<
  TablesInsert<'transaction'>,
  'id' | 'created_at' | 'updated_at'
>;
/** `created_at` stays writable here: the seed backdates it onto the plan. */
type SavingsGoalInsert = Omit<
  TablesInsert<'savings_goal'>,
  'id' | 'updated_at'
>;

type TemplateLineRow = Tables<'template_line'>;
type BudgetLineRow = Tables<'budget_line'>;

/**
 * Seeds the demo data. Amounts are encrypted with `DEMO_CLIENT_KEY_BUFFER`.
 * Each method takes the client of the freshly created demo session, because the
 * seed runs outside the request context (CLS).
 */
@Injectable()
export class SupabaseDemoRepository {
  constructor(
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  async insertTemplates(
    templates: DemoTemplateSeed[],
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededTemplate[]> {
    const rows: TemplateInsert[] = templates.map((t) => ({
      user_id: t.userId,
      name: t.name,
      description: t.description,
      is_default: t.isDefault,
    }));

    const { data, error } = await supabase
      .from('template')
      .insert(rows)
      .select();

    return this.insertedRowsOrThrow(data, error, 'insertDemoTemplates').map(
      (row) => ({ id: row.id }),
    );
  }

  /**
   * Insert the canonical 4-kind set of demo template lines. The repo owns the
   * per-kind spec data and encrypts amounts internally.
   */
  async insertCanonicalTemplateLines(
    templateIds: DemoTemplateIds,
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededTemplateLine[]> {
    const seeds: DemoTemplateLineSeed[] = [
      ...getStandardMonthLines(templateIds.standardId),
      ...getVacationMonthLines(templateIds.vacationId),
      ...getSavingsMonthLines(templateIds.savingsId),
      ...getHolidayMonthLines(templateIds.holidayId),
    ];

    if (seeds.length === 0) return [];

    const dek = await this.getDemoDek(userId);

    const rows: TemplateLineInsert[] = seeds.map((seed) => ({
      template_id: seed.templateId,
      name: seed.name,
      amount: this.encryption.encryptAmount(seed.amount, dek),
      kind: seed.kind,
      recurrence: seed.recurrence,
      description: seed.description,
      original_amount: null,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
    }));

    const { data, error } = await supabase
      .from('template_line')
      .insert(rows)
      .select();

    return this.insertedRowsOrThrow(data, error, 'insertDemoTemplateLines').map(
      (row) => this.toSeededTemplateLine(row, dek),
    );
  }

  async insertBudgets(
    budgets: DemoBudgetSeed[],
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededBudget[]> {
    const rows: BudgetInsert[] = budgets.map((b) => ({
      user_id: b.userId,
      month: b.month,
      year: b.year,
      description: b.description,
      template_id: b.templateId,
      ending_balance: null,
    }));

    const { data, error } = await supabase
      .from('monthly_budget')
      .insert(rows)
      .select();

    return this.insertedRowsOrThrow(data, error, 'insertDemoBudgets').map(
      (row) => ({
        id: row.id,
        month: row.month,
        year: row.year,
        templateId: row.template_id,
      }),
    );
  }

  /**
   * Returns the inserted lines: their generated ids are what lets a seeded
   * transaction point at the envelope it consumes.
   */
  async insertBudgetLines(
    lines: DemoBudgetLineSeed[],
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededBudgetLine[]> {
    if (lines.length === 0) return [];

    const dek = await this.getDemoDek(userId);

    const rows: BudgetLineInsert[] = lines.map((line) => ({
      budget_id: line.budgetId,
      template_line_id: line.templateLineId,
      savings_goal_id: null,
      name: line.name,
      amount: this.encryption.encryptAmount(line.amount, dek),
      kind: line.kind,
      recurrence: line.recurrence,
      is_manually_adjusted: false,
      checked_at: line.checkedAt,
      spread_group_id: line.spreadGroupId,
      original_amount: null,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
    }));

    const { data, error } = await supabase
      .from('budget_line')
      .insert(rows)
      .select();

    return this.insertedRowsOrThrow(data, error, 'insertDemoBudgetLines').map(
      (row) => this.toSeededBudgetLine(row),
    );
  }

  async insertTransactions(
    transactions: DemoTransactionSeed[],
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    if (transactions.length === 0) return;

    const dek = await this.getDemoDek(userId);

    const rows: TransactionInsert[] = transactions.map((tx) => ({
      budget_id: tx.budgetId,
      budget_line_id: tx.budgetLineId,
      name: tx.name,
      amount: this.encryption.encryptAmount(tx.amount, dek),
      kind: tx.kind,
      transaction_date: tx.transactionDate,
      checked_at: tx.checkedAt,
      original_amount: null,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
    }));

    const { data: insertedRows, error } = await supabase
      .from('transaction')
      .insert(rows)
      .select('id');

    await this.linkTransactionTags(
      transactions,
      this.insertedRowsOrThrow(
        insertedRows,
        error,
        'insertDemoTransactions',
      ).map((row) => row.id),
      userId,
      supabase,
    );
  }

  /** Seeds demo tags from seed tagNames and links them (PUL-18 showcase). */
  private async linkTransactionTags(
    transactions: DemoTransactionSeed[],
    insertedIds: string[],
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    const tagNames = [...new Set(transactions.map((tx) => tx.tagName))];
    const tagKey = (name: string): string =>
      name.normalize('NFC').toLowerCase();

    // PostgREST cannot filter on the lower+NFC expression used by the unique
    // index, so compare the user's tags with the same canonical key locally.
    const { data: existingTags, error: fetchError } = await supabase
      .from('tag')
      .select('id, name')
      .eq('user_id', userId);

    if (fetchError) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR,
        undefined,
        { operation: 'fetchDemoTags', supabaseError: fetchError },
        { cause: fetchError },
      );
    }

    const tagIdByName = new Map(
      (existingTags ?? []).map((tag) => [tagKey(tag.name), tag.id]),
    );
    const missingNames = tagNames.filter(
      (name) => !tagIdByName.has(tagKey(name)),
    );

    if (missingNames.length) {
      const { data: createdTags, error: tagError } = await supabase
        .from('tag')
        .insert(missingNames.map((name) => ({ user_id: userId, name })))
        .select('id, name');

      for (const tag of this.insertedRowsOrThrow(
        createdTags,
        tagError,
        'insertDemoTags',
      )) {
        tagIdByName.set(tagKey(tag.name), tag.id);
      }
    }
    const links = transactions.flatMap((tx, index) => {
      const tagId = tagIdByName.get(tagKey(tx.tagName));
      return tagId
        ? [{ transaction_id: insertedIds[index], tag_id: tagId }]
        : [];
    });

    if (!links.length) return;

    const { error: linkError } = await supabase
      .from('transaction_tag')
      .insert(links);

    if (linkError) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR,
        undefined,
        { operation: 'linkDemoTransactionTags', supabaseError: linkError },
        { cause: linkError },
      );
    }
  }

  /** The repo encrypts `targetAmount` and `initialAmount` internally. */
  async insertSavingsGoals(
    goals: DemoSavingsGoalSeed[],
    userId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<DemoSeededSavingsGoal[]> {
    if (goals.length === 0) return [];

    const dek = await this.getDemoDek(userId);

    // `created_at` is backdated onto the plan's start. Progress anchors its
    // history on `max(createdAt, startDate)`, so a goal created now would
    // discard every backfilled contribution and show the initial amount alone
    // next to a list of contributions it claims not to count.
    const rows: SavingsGoalInsert[] = goals.map((goal) => ({
      user_id: goal.userId,
      created_at: goal.startDate ?? undefined,
      name: goal.name,
      target_amount: this.encryption.encryptAmount(goal.targetAmount, dek),
      initial_amount: this.encryption.encryptAmount(goal.initialAmount, dek),
      original_target_amount: null,
      status: goal.status,
      start_date: goal.startDate,
      target_date: goal.targetDate,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
    }));

    const { data, error } = await supabase
      .from('savings_goal')
      .insert(rows)
      .select();

    return this.insertedRowsOrThrow(data, error, 'insertDemoSavingsGoals').map(
      (row) => ({ id: row.id, name: row.name }),
    );
  }

  /** Points existing prévisions Épargne at the goal they feed. */
  async linkBudgetLinesToSavingsGoal(
    budgetLineIds: string[],
    savingsGoalId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    if (budgetLineIds.length === 0) return;

    const { error } = await supabase
      .from('budget_line')
      .update({ savings_goal_id: savingsGoalId })
      .in('id', budgetLineIds);

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR,
        undefined,
        { operation: 'linkDemoBudgetLinesToSavingsGoal', supabaseError: error },
        { cause: error },
      );
    }
  }

  /**
   * Points the Mois Type's recurring lines at the goal they feed, so a budget
   * generated later keeps the link (`SAVINGS.md` §3.2). Reserved for open-ended
   * goals: §3.5 forbids a dated one from posing a recurrence there.
   */
  async linkTemplateLinesToSavingsGoal(
    templateLineIds: string[],
    savingsGoalId: string,
    supabase: AuthenticatedSupabaseClient,
  ): Promise<void> {
    if (templateLineIds.length === 0) return;

    const { error } = await supabase
      .from('template_line')
      .update({ savings_goal_id: savingsGoalId })
      .in('id', templateLineIds);

    if (error) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR,
        undefined,
        {
          operation: 'linkDemoTemplateLinesToSavingsGoal',
          supabaseError: error,
        },
        { cause: error },
      );
    }
  }

  /**
   * The rows an insert claims to have written, or nothing at all.
   *
   * An errorless null is a real answer, not a typing artefact: postgrest-js
   * turns a bodyless 404 into a 204 and leaves both fields null. Every seed
   * step keys off the rows the one before it returned, so reading that as an
   * empty list would carry on and build the blank demo this module exists to
   * prevent — the failure has to stop here, where it can still name itself.
   */
  private insertedRowsOrThrow<T>(
    data: T[] | null,
    error: unknown,
    operation: string,
  ): T[] {
    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR,
        undefined,
        { operation, supabaseError: error },
        { cause: error ?? undefined },
      );
    }

    return data;
  }

  private async getDemoDek(userId: string): Promise<Buffer> {
    return this.encryption.ensureDemoUserDEK(userId);
  }

  private toSeededBudgetLine(row: BudgetLineRow): DemoSeededBudgetLine {
    return {
      id: row.id,
      budgetId: row.budget_id,
      name: row.name,
      kind: row.kind,
    };
  }

  private toSeededTemplateLine(
    row: TemplateLineRow,
    dek: Buffer,
  ): DemoSeededTemplateLine {
    return {
      id: row.id,
      templateId: row.template_id,
      name: row.name,
      amount: row.amount
        ? this.encryption.tryDecryptAmount(row.amount, dek, 0)
        : 0,
      kind: row.kind,
      recurrence: row.recurrence,
    };
  }
}

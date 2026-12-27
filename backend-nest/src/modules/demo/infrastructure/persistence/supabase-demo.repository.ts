import { Inject, Injectable } from '@nestjs/common';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import type { DemoRows } from '../../domain/demo-rows';

@Injectable()
export class SupabaseDemoRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  /** Writes with the client of the demo session, which owns every row. */
  async insertAll(userId: string, rows: DemoRows): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const dek = await this.encryption.ensureDemoUserDEK(userId);
    const encrypt = (amount: number) =>
      this.encryption.encryptAmount(amount, dek);
    // Everything is encrypted before the first write: another request may wipe
    // the shared key during an await.
    const templateLines = rows.templateLines.map((line) => ({
      ...line,
      amount: encrypt(line.amount),
      savings_goal_id: null,
    }));
    const budgetLines = rows.budgetLines.map((line) => ({
      ...line,
      amount: encrypt(line.amount),
      savings_goal_id: null,
    }));
    const transactions = rows.transactions.map((transaction) => ({
      ...transaction,
      amount: encrypt(transaction.amount),
    }));
    const savingsGoals = rows.savingsGoals.map((goal) => ({
      ...goal,
      target_amount: encrypt(goal.target_amount),
      initial_amount: encrypt(goal.initial_amount),
    }));

    await insertedRows(
      supabase.from('template').insert(rows.templates).select('id'),
      'insertDemoTemplates',
    );
    await insertedRows(
      supabase.from('template_line').insert(templateLines).select('id'),
      'insertDemoTemplateLines',
    );
    await insertedRows(
      supabase.from('monthly_budget').insert(rows.budgets).select('id'),
      'insertDemoBudgets',
    );
    await insertedRows(
      supabase.from('budget_line').insert(budgetLines).select('id'),
      'insertDemoBudgetLines',
    );
    await insertedRows(
      supabase.from('transaction').insert(transactions).select('id'),
      'insertDemoTransactions',
    );
    await this.#tagTransactions(userId, rows.transactionTags);

    // Goals and their links come last: when one is refused, the months stay.
    await insertedRows(
      supabase.from('savings_goal').insert(savingsGoals).select('id'),
      'insertDemoSavingsGoals',
    );
    for (const goal of rows.savingsGoals) {
      for (const [table, lines, operation] of [
        ['budget_line', rows.budgetLines, 'linkDemoBudgetLinesToSavingsGoal'],
        [
          'template_line',
          rows.templateLines,
          'linkDemoTemplateLinesToSavingsGoal',
        ],
      ] as const) {
        const ids = lines
          .filter((line) => line.savings_goal_id === goal.id)
          .map((line) => line.id);
        if (!ids.length) continue;
        const { error } = await supabase
          .from(table)
          .update({ savings_goal_id: goal.id })
          .in('id', ids);
        if (error) throw seedFailed(error, operation);
      }
    }
  }

  async #tagTransactions(
    userId: string,
    transactionTags: DemoRows['transactionTags'],
  ): Promise<void> {
    const supabase = this.supabaseProvider.client;
    // PostgREST cannot filter on the lower+NFC expression of the unique index,
    // so the user's tags are compared here with the same key.
    const tagKey = (name: string) => name.normalize('NFC').toLowerCase();
    const { data: existingTags, error: fetchError } = await supabase
      .from('tag')
      .select('id, name')
      .eq('user_id', userId);
    if (fetchError) throw seedFailed(fetchError, 'fetchDemoTags');

    const tagIds = new Map(
      existingTags?.map((tag) => [tagKey(tag.name), tag.id]),
    );
    const missing = [
      ...new Set(transactionTags.map(({ tagName }) => tagName)),
    ].filter((name) => !tagIds.has(tagKey(name)));
    if (missing.length) {
      const created = await insertedRows(
        supabase
          .from('tag')
          .insert(missing.map((name) => ({ user_id: userId, name })))
          .select('id, name'),
        'insertDemoTags',
      );
      for (const tag of created) tagIds.set(tagKey(tag.name), tag.id);
    }

    const { error } = await supabase.from('transaction_tag').insert(
      transactionTags.map(({ transactionId, tagName }) => ({
        transaction_id: transactionId,
        tag_id: tagIds.get(tagKey(tagName))!,
      })),
    );
    if (error) throw seedFailed(error, 'linkDemoTransactionTags');
  }
}

const seedFailed = (error: unknown, operation: string) =>
  queryFailed(ERROR_DEFINITIONS.INTERNAL_SERVER, error, { operation });

/**
 * postgrest-js turns a bodyless 404 into a 204 with neither rows nor error:
 * going on would build the blank demo this module exists to prevent.
 */
async function insertedRows<T>(
  insert: PromiseLike<{ data: T[] | null; error: unknown }>,
  operation: string,
): Promise<T[]> {
  const { data, error } = await insert;
  if (error || !data) throw seedFailed(error, operation);
  return data;
}

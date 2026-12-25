import { Inject, Injectable } from '@nestjs/common';
import type { Buffer } from 'node:buffer';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { fetchAllPages } from '@common/utils/postgrest-pagination';
import { fetchSideAccounts } from '@common/utils/side-accounts';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import {
  movementSide,
  periodIndex,
  separatedAccountIds,
  type BudgetPeriod,
  type TagCreate,
  type TagUpdate,
} from 'pulpe-shared';
import type {
  Tag,
  TagHistoryContribution,
  TagHistoryContributions,
  TagInsert,
  TagRow,
} from '../../domain/tag.entity';

const POSTGRES_UNIQUE_VIOLATION = '23505';
const POSTGREST_NO_ROWS = 'PGRST116';

interface TaggedExpense {
  amount: string;
  account_id: string | null;
  /** On a movement only. */
  budget_line_id?: string | null;
  budget_line?: { account_id: string | null } | null;
  monthly_budget: BudgetPeriod;
}

@Injectable()
export class SupabaseTagRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  async findAll(): Promise<Tag[]> {
    const supabase = this.supabaseProvider.client;
    const userId = this.supabaseProvider.user.id;
    const { data, error } = await supabase
      .from('tag')
      .select('*')
      .eq('user_id', userId)
      .order('name', { ascending: true });

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.TAG_FETCH_FAILED, error, {
        operation: 'listTags',
      });
    }

    return (data ?? []).map((row) => this.toEntity(row));
  }

  async findById(id: string): Promise<Tag> {
    const supabase = this.supabaseProvider.client;
    const userId = this.supabaseProvider.user.id;
    const { data, error } = await supabase
      .from('tag')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .single();

    const loggingContext = { operation: 'getTag', entityId: id };
    if (error?.code === POSTGREST_NO_ROWS || (!error && !data)) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_NOT_FOUND,
        error,
        loggingContext,
        { id },
      );
    }
    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_FETCH_FAILED,
        error,
        loggingContext,
      );
    }

    return this.toEntity(data);
  }

  async findHistoryContributions(
    id: string,
    startPeriod: BudgetPeriod,
    endPeriod: BudgetPeriod,
  ): Promise<TagHistoryContributions> {
    const taggedExpenses = (table: 'budget_line' | 'transaction') =>
      this.#findTaggedExpenses(table, id, startPeriod, endPeriod);
    const [accounts, planned, actual] = await Promise.all([
      fetchSideAccounts(
        this.supabaseProvider.client,
        this.supabaseProvider.user.id,
      ),
      taggedExpenses('budget_line'),
      taggedExpenses('transaction'),
    ]).catch((error: unknown) => {
      throw queryFailed(ERROR_DEFINITIONS.TAG_FETCH_FAILED, error, {
        operation: 'getTagHistory',
        entityId: id,
      });
    });
    if (!planned.length && !actual.length) return { planned: [], actual: [] };

    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    const separatedIds = separatedAccountIds(accounts);
    return {
      planned: this.#toHistoryContributions(planned, separatedIds, dek),
      actual: this.#toHistoryContributions(actual, separatedIds, dek),
    };
  }

  async insert(input: TagCreate): Promise<Tag> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const row: TagInsert = { user_id: user.id, name: input.name };

    const { data, error } = await supabase
      .from('tag')
      .insert(row)
      .select('*')
      .single();

    if (error?.code === POSTGRES_UNIQUE_VIOLATION) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_ALREADY_EXISTS,
        error,
        { operation: 'createTag' },
        { name: input.name },
      );
    }

    if (error || !data) {
      throw queryFailed(ERROR_DEFINITIONS.TAG_CREATE_FAILED, error, {
        operation: 'createTag',
      });
    }

    return this.toEntity(data);
  }

  async update(id: string, patch: TagUpdate): Promise<Tag> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;
    const updateRow: Partial<TagInsert> = {};
    if (patch.name !== undefined) updateRow.name = patch.name;

    const { data, error } = await supabase
      .from('tag')
      .update(updateRow)
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error?.code === POSTGRES_UNIQUE_VIOLATION) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_ALREADY_EXISTS,
        error,
        { operation: 'updateTag', entityId: id },
        { name: patch.name },
      );
    }

    if (error?.code === POSTGREST_NO_ROWS || (!error && !data)) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_NOT_FOUND,
        error,
        { operation: 'updateTag', entityId: id },
        { id },
      );
    }

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_UPDATE_FAILED,
        error,
        { operation: 'updateTag', entityId: id },
        { id },
      );
    }

    return this.toEntity(data);
  }

  async delete(id: string): Promise<void> {
    const supabase = this.supabaseProvider.client;
    const userId = this.supabaseProvider.user.id;
    const { error } = await supabase
      .from('tag')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) {
      throw queryFailed(
        ERROR_DEFINITIONS.TAG_DELETE_FAILED,
        error,
        { operation: 'deleteTag', entityId: id },
        { id },
      );
    }
  }

  async #findTaggedExpenses(
    table: 'budget_line' | 'transaction',
    tagId: string,
    startPeriod: BudgetPeriod,
    endPeriod: BudgetPeriod,
  ): Promise<TaggedExpense[]> {
    // A movement also reads its prévision, whose account it follows.
    const account =
      table === 'transaction'
        ? 'account_id, budget_line_id, budget_line(account_id)'
        : 'account_id';
    const rows = await fetchAllPages((from, to) =>
      this.supabaseProvider.client
        .from(`${table}_tag`)
        .select(
          `expense:${table}!inner(amount, ${account}, monthly_budget!inner(month, year))` as string,
        )
        .eq('tag_id', tagId)
        .eq('expense.kind', 'expense')
        .eq('expense.monthly_budget.user_id', this.supabaseProvider.user.id)
        .gte('expense.monthly_budget.year', startPeriod.year)
        .lte('expense.monthly_budget.year', endPeriod.year)
        .order(`${table}_id`)
        .range(from, to)
        .overrideTypes<{ expense: TaggedExpense }[], { merge: false }>(),
    );
    const start = periodIndex(startPeriod);
    const end = periodIndex(endPeriod);
    return rows
      .map(({ expense }) => expense)
      .filter((expense) => {
        const index = periodIndex(expense.monthly_budget);
        return index >= start && index <= end;
      });
  }

  /** A separated account's movement counts in no budget total. */
  #toHistoryContributions(
    expenses: TaggedExpense[],
    separatedIds: ReadonlySet<string>,
    dek: Buffer,
  ): TagHistoryContribution[] {
    return expenses
      .filter(
        (expense) =>
          movementSide(
            {
              accountId: expense.account_id,
              budgetLineId: expense.budget_line_id,
            },
            separatedIds,
            new Map([
              [
                expense.budget_line_id ?? '',
                expense.budget_line?.account_id ?? null,
              ],
            ]),
          ) !== 'separated',
      )
      .map((expense) => ({
        ...expense.monthly_budget,
        amount: this.encryption.decryptAmount(expense.amount, dek),
      }));
  }

  private toEntity(row: TagRow): Tag {
    return {
      id: row.id,
      userId: row.user_id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

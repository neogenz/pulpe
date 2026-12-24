import { Inject, Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  fetchAllPages,
  fetchRowsByParentIds,
} from '@common/utils/postgrest-pagination';
import { fetchSideAccounts } from '@common/utils/side-accounts';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import type { TablesInsert } from '../../../../types/database.types';
import type {
  AttachableLine,
  ImportTargetBudget,
  PlannedImport,
} from '../../domain/transaction-import.entity';
import { toTransactionDate } from '../../domain/transaction-import.formulas';

type TransactionInsert = TablesInsert<'transaction'>;

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class SupabaseTransactionImportRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  /** The caller's budget; throws BUDGET_NOT_FOUND for a missing or foreign one. */
  async findTargetBudget(budgetId: string): Promise<ImportTargetBudget> {
    const user = this.supabaseProvider.user;
    const { data, error } = await this.supabaseProvider.client
      .from('monthly_budget')
      .select('id, month, year')
      .eq('id', budgetId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
        { id: budgetId },
        {
          operation: 'transactionImport.findTargetBudget',
          userId: user.id,
          entityId: budgetId,
          entityType: 'budget',
          supabaseError: error,
        },
        { cause: error ?? undefined },
      );
    }
    return data;
  }

  /** The budget's Prévisions an import may attach to, amounts decrypted. */
  async findAttachableLines(budgetId: string): Promise<AttachableLine[]> {
    const supabase = this.supabaseProvider.client;
    const user = this.supabaseProvider.user;

    try {
      // A withdrawal from a savings goal (active or broken link) can only be
      // realised under the goal's balance check: never offered to an import.
      const rows = await fetchAllPages((from, to) =>
        supabase
          .from('budget_line')
          .select('id, name, kind, amount, account_id')
          .eq('budget_id', budgetId)
          .is('source_savings_goal_id', null)
          .is('source_savings_goal_name', null)
          .order('id', { ascending: true })
          .range(from, to),
      );
      if (rows.length === 0) return [];

      const dek = await this.encryption.getDekFor(user);
      const separatedNames = new Map(
        (await fetchSideAccounts(supabase, user.id))
          .filter((account) => account.separatedFromBudget)
          .map((account) => [account.id, account.name]),
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        kind: row.kind,
        amount: this.encryption.tryDecryptAmount(row.amount, dek, 0),
        separatedAccountName:
          (row.account_id && separatedNames.get(row.account_id)) || null,
      }));
    } catch (cause) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_FETCH_FAILED,
        undefined,
        {
          operation: 'transactionImport.findAttachableLines',
          userId: user.id,
          entityId: budgetId,
          entityType: 'budget',
        },
        { cause },
      );
    }
  }

  /** Keyed fingerprints for the caller, one per material, same order. */
  fingerprint(materials: readonly string[]): string[] {
    return this.encryption.fingerprints(
      this.supabaseProvider.user.id,
      materials,
    );
  }

  /** The subset of `fingerprints` already carried by one of the caller's Réels. */
  async findImportedFingerprints(
    fingerprints: readonly string[],
  ): Promise<ReadonlySet<string>> {
    if (fingerprints.length === 0) return new Set();
    const supabase = this.supabaseProvider.client;

    try {
      // The ledger, not the Réels: a Réel spread, postponed or deleted after
      // its import keeps its operation imported. RLS scopes the read to the
      // caller's budgets; fingerprints are per-user anyway.
      const rows = await fetchRowsByParentIds(
        [...new Set(fingerprints)],
        (chunk, from, to) =>
          supabase
            .from('transaction_import_fingerprint')
            .select('fingerprint')
            .in('fingerprint', chunk)
            .order('fingerprint', { ascending: true })
            .range(from, to),
      );
      return new Set(rows.map((row) => row.fingerprint));
    } catch (cause) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_FETCH_FAILED,
        undefined,
        {
          operation: 'transactionImport.findImportedFingerprints',
          userId: this.supabaseProvider.user.id,
        },
        { cause },
      );
    }
  }

  /**
   * Creates every planned Réel in ONE statement: all rows or none. Throws
   * TRANSACTION_IMPORT_CONFLICT when one of them was imported in the meantime.
   * Free Réels take `defaultAccountId`; attached ones follow their Prévision.
   */
  async insertAll(
    budgetId: string,
    planned: readonly PlannedImport[],
    defaultAccountId: string | null,
  ): Promise<void> {
    if (planned.length === 0) return;
    const user = this.supabaseProvider.user;

    const encrypted = await this.encryption.prepareAmountsData(
      planned.map((entry) => entry.amount),
      user.id,
      user.clientKey,
    );
    const rows: TransactionInsert[] = planned.map((entry, index) => ({
      budget_id: budgetId,
      budget_line_id: entry.budgetLineId,
      // CA4: an attached Réel follows its Prévision's account, stores none.
      account_id: entry.budgetLineId === null ? defaultAccountId : null,
      name: entry.name,
      amount: encrypted[index].amount,
      kind: entry.kind,
      transaction_date: toTransactionDate(entry.date),
      checked_at: entry.checkedAt,
      import_fingerprint: entry.fingerprint,
    }));

    // One PostgREST request is one INSERT statement: every row lands, or the
    // statement fails and none does.
    const { error } = await this.supabaseProvider.client
      .from('transaction')
      .insert(rows);

    if (!error) return;

    const loggingContext = {
      operation: 'transactionImport.insertAll',
      userId: user.id,
      entityId: budgetId,
      entityType: 'budget',
      rowCount: rows.length,
      supabaseError: error,
    };
    if (error.code === UNIQUE_VIOLATION) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_IMPORT_CONFLICT,
        undefined,
        loggingContext,
        { cause: error },
      );
    }
    throw new BusinessException(
      ERROR_DEFINITIONS.TRANSACTION_IMPORT_FAILED,
      undefined,
      loggingContext,
      { cause: error },
    );
  }
}

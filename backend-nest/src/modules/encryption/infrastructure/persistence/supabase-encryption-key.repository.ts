import { Injectable } from '@nestjs/common';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type {
  RekeyAssetSnapshotRpcPayload,
  RekeyAssetTransferRpcPayload,
  RekeyBudgetLineRpcPayload,
  RekeyMonthlyBudgetRpcPayload,
  RekeyPlanWithdrawalRpcPayload,
  RekeySavingsGoalRpcPayload,
  RekeyTemplateLineRpcPayload,
  RekeyTransactionRpcPayload,
} from './schemas/rpc-payload.schemas';

export interface RekeyRpcPayloads {
  budgetLines: RekeyBudgetLineRpcPayload[];
  transactions: RekeyTransactionRpcPayload[];
  templateLines: RekeyTemplateLineRpcPayload[];
  savingsGoals: RekeySavingsGoalRpcPayload[];
  monthlyBudgets: RekeyMonthlyBudgetRpcPayload[];
  planWithdrawals: RekeyPlanWithdrawalRpcPayload[];
  assetSnapshots: RekeyAssetSnapshotRpcPayload[];
  assetTransfers: RekeyAssetTransferRpcPayload[];
  startingAmount: string | null;
}

/**
 * Every access uses the service role, which skips row level security: each
 * query must filter on the user.
 */
@Injectable()
export class SupabaseEncryptionKeyRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  /** What a key derivation needs. The wrapped key stays in the database. */
  async findSaltByUserId(userId: string) {
    const row = await this.#keys()
      .select('salt, kdf_iterations, key_check')
      .eq('user_id', userId)
      .single();
    return this.#rowOrNull(row, userId, 'findSaltByUserId');
  }

  async findByUserId(userId: string) {
    const row = await this.#keys()
      .select('salt, kdf_iterations, wrapped_dek, key_check')
      .eq('user_id', userId)
      .single();
    return this.#rowOrNull(row, userId, 'findByUserId');
  }

  async getVaultStatus(userId: string) {
    const row = await this.findByUserId(userId);
    const pinCodeConfigured = row?.key_check != null;
    const recoveryKeyConfigured = row?.wrapped_dek != null;
    return {
      pinCodeConfigured,
      recoveryKeyConfigured,
      vaultCodeConfigured: pinCodeConfigured && recoveryKeyConfigured,
    };
  }

  /** Keeps the salt already stored: read it again to know which one won. */
  async upsertSalt(
    userId: string,
    saltHex: string,
    kdfIterations: number,
  ): Promise<void> {
    const { error } = await this.#keys().upsert(
      { user_id: userId, salt: saltHex, kdf_iterations: kdfIterations },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
    if (error) throw this.#failure(error, userId, 'upsertSalt');
  }

  async updateWrappedDEK(
    userId: string,
    wrappedDEK: string | null,
  ): Promise<void> {
    const { error } = await this.#keys()
      .update({ wrapped_dek: wrappedDEK })
      .eq('user_id', userId);
    if (error) throw this.#failure(error, userId, 'updateWrappedDEK');
  }

  /** False when a recovery key was already stored. */
  async updateWrappedDEKIfNull(
    userId: string,
    wrappedDEK: string,
  ): Promise<boolean> {
    const { data, error } = await this.#keys()
      .update({ wrapped_dek: wrappedDEK, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('wrapped_dek', null)
      .select('user_id')
      .maybeSingle();
    if (error) throw this.#failure(error, userId, 'updateWrappedDEKIfNull');
    return data !== null;
  }

  async updateKeyCheckIfNull(userId: string, keyCheck: string): Promise<void> {
    const { error } = await this.#keys()
      .update({ key_check: keyCheck, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('key_check', null);
    if (error) throw this.#failure(error, userId, 'updateKeyCheckIfNull');
  }

  /** False when another request initialized the vault first. */
  async initializeVaultIfEmpty(
    userId: string,
    keyCheck: string,
    wrappedDEK: string,
  ): Promise<boolean> {
    const { data, error } = await this.#keys()
      .update({
        key_check: keyCheck,
        wrapped_dek: wrappedDEK,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .is('key_check', null)
      .is('wrapped_dek', null)
      .select('user_id')
      .maybeSingle();
    if (error) throw this.#failure(error, userId, 'initializeVaultIfEmpty');
    return data !== null;
  }

  /**
   * Re-encryption of every amount owned by the user, atomic with the new
   * `key_check`. Runs on the service-role client: the RPC is not executable by
   * `authenticated`, so a stolen JWT can neither call it nor write `key_check`
   * directly. Ownership is enforced inside the function by `p_user_id`.
   */
  async rekeyUserData(
    userId: string,
    payloads: RekeyRpcPayloads,
    keyCheck: string,
  ): Promise<void> {
    const supabase = this.supabaseService.getServiceRoleClient();
    const { error } = await supabase.rpc(
      'rekey_user_encrypted_data_with_asset_transfers',
      {
        p_user_id: userId,
        p_asset_transfers: payloads.assetTransfers,
        p_starting_amount: payloads.startingAmount ?? undefined,
        p_asset_snapshots: payloads.assetSnapshots,
        p_plan_withdrawals: payloads.planWithdrawals,
        p_budget_lines: payloads.budgetLines,
        p_transactions: payloads.transactions,
        p_template_lines: payloads.templateLines,
        p_savings_goals: payloads.savingsGoals,
        p_monthly_budgets: payloads.monthlyBudgets,
        p_key_check: keyCheck,
      },
    );

    if (error) {
      throw queryFailed(ERROR_DEFINITIONS.ENCRYPTION_REKEY_FAILED, error, {
        userId,
        operation: 'rekey.rpc_failure',
      });
    }
  }

  #keys() {
    return this.supabaseService
      .getServiceRoleClient()
      .from('user_encryption_key');
  }

  #rowOrNull<Row>(
    { data, error }: { data: Row | null; error: { code?: string } | null },
    userId: string,
    operation: string,
  ): Row | null {
    // PGRST116: `.single()` found no row.
    if (error && error.code !== 'PGRST116') {
      throw this.#failure(error, userId, operation);
    }
    return data;
  }

  #failure(error: unknown, userId: string, operation: string) {
    return queryFailed(ERROR_DEFINITIONS.ENCRYPTION_REPOSITORY_FAILURE, error, {
      userId,
      operation,
    });
  }
}

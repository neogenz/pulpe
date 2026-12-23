import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.types';
import { SupabaseEncryptionKeyRepository } from './infrastructure/persistence/supabase-encryption-key.repository';
import { AesGcmCryptoService } from './infrastructure/crypto/aes-gcm.crypto-service';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';

const TEST_MASTER_KEY = '11'.repeat(32);
const OLD_CLIENT_KEY_HEX = 'aa'.repeat(32);
const NEW_CLIENT_KEY_HEX = 'bb'.repeat(32);
const RECOVERED_CLIENT_KEY_HEX = 'cc'.repeat(32);

class TestConfigService {
  constructor(private readonly values: Record<string, string>) {}

  get<T>(key: string): T | undefined {
    return this.values[key] as T;
  }
}

function isMissingTableError(error: { message?: string } | null): boolean {
  const message = error?.message ?? '';
  return (
    message.includes("Could not find the table 'public.user_encryption_key'") ||
    message.includes('relation "user_encryption_key" does not exist')
  );
}

async function createTestUser(
  adminClient: SupabaseClient<Database>,
): Promise<{ id: string; email: string }> {
  const email = `encryption-it-${Date.now()}@test.local`;
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password: 'test-password-123',
    email_confirm: true,
  });

  if (error || !data?.user) {
    throw new Error(
      `Failed to create test user: ${error?.message ?? 'unknown'}`,
    );
  }

  return { id: data.user.id, email };
}

async function cleanupUserData(
  adminClient: SupabaseClient<Database>,
  ids: {
    userId: string;
    budgetId: string;
    templateId: string;
  },
): Promise<void> {
  await adminClient.from('transaction').delete().eq('budget_id', ids.budgetId);
  await adminClient.from('budget_line').delete().eq('budget_id', ids.budgetId);
  await adminClient.from('monthly_budget').delete().eq('id', ids.budgetId);
  await adminClient
    .from('template_line')
    .delete()
    .eq('template_id', ids.templateId);
  await adminClient.from('template').delete().eq('id', ids.templateId);
  await adminClient.from('savings_goal').delete().eq('user_id', ids.userId);
  await adminClient
    .from('user_encryption_key')
    .delete()
    .eq('user_id', ids.userId);
  await adminClient.auth.admin.deleteUser(ids.userId);
}

async function getUserEncryptionKeyState(
  adminClient: SupabaseClient<Database>,
  userId: string,
): Promise<{
  salt: string;
  wrapped_dek: string | null;
  key_check: string | null;
}> {
  const { data, error } = await adminClient
    .from('user_encryption_key')
    .select('salt, wrapped_dek, key_check')
    .eq('user_id', userId)
    .single();

  if (error || !data) {
    throw new Error(
      `Failed to read user_encryption_key for ${userId}: ${error?.message ?? 'missing row'}`,
    );
  }

  return data;
}

describe('Encryption integration (local Supabase)', () => {
  let hasSupabase = false;
  let supabaseEnv: SupabaseEnv;
  let adminClient: SupabaseClient<Database>;
  let encryptionService: AesGcmCryptoService;
  // A rekey derives the new key while the canary still belongs to the old one,
  // so this instance sees every vault as canary-less and only derives.
  let newKeyDerivation: AesGcmCryptoService;

  async function initializeTestVault(
    userId: string,
    clientKey: Buffer,
  ): Promise<{ dek: Buffer; recoveryKey: string }> {
    await encryptionService.getUserSalt(userId);
    const { formatted } = await encryptionService.createRecoveryKey(
      userId,
      clientKey,
      adminClient,
    );
    return {
      dek: await encryptionService.ensureUserDEK(userId, clientKey),
      recoveryKey: formatted,
    };
  }

  beforeAll(async () => {
    const env = await ensureSupabaseAvailable().catch((error) => {
      if (IS_DEDICATED_INTEGRATION_RUN) throw error;
      return null;
    });
    if (!env) return;

    supabaseEnv = env;
    const configService = new TestConfigService({
      SUPABASE_URL: env.apiUrl,
      SUPABASE_ANON_KEY: env.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
      ENCRYPTION_MASTER_KEY: TEST_MASTER_KEY,
    }) as unknown as ConfigService;
    const supabaseService = new SupabaseService(configService);
    const repository = new SupabaseEncryptionKeyRepository(supabaseService);

    adminClient = supabaseService.getServiceRoleClient();
    const { error: schemaError } = await adminClient
      .from('user_encryption_key')
      .select('user_id')
      .limit(1);
    if (schemaError) {
      if (isMissingTableError(schemaError)) {
        if (IS_DEDICATED_INTEGRATION_RUN) {
          throw new Error(
            'Supabase encryption schema is missing in CI (user_encryption_key table not found).',
          );
        }
        return;
      }
      throw new Error(
        `Supabase is reachable but encryption schema is not ready: ${schemaError.message}`,
      );
    }

    const testId = randomUUID();
    const { error: insertError } = await adminClient
      .from('budget_line')
      .insert({
        id: testId,
        budget_id: randomUUID(),
        name: 'Schema test',
        amount: 'test-string-value',
        kind: 'expense' as const,
        recurrence: 'fixed' as const,
        is_manually_adjusted: false,
      });
    if (
      insertError?.message?.includes('invalid input syntax for type numeric')
    ) {
      if (!IS_DEDICATED_INTEGRATION_RUN) {
        console.warn(
          'Supabase schema is outdated: amount columns are still numeric. ' +
            'Run from backend-nest/: bun run supabase:reset',
        );
        return;
      }
      throw new Error(
        'Supabase schema version mismatch: amount columns should be text (encrypted) but are numeric. ' +
          'Run `bun run supabase:reset` from backend-nest/ to apply migrations and encrypt seed amounts.',
      );
    }
    // Any other error (FK violation, etc.) confirms amount accepted text → schema OK
    if (!insertError) {
      await adminClient.from('budget_line').delete().eq('id', testId);
    }

    hasSupabase = true;
    const mockLogger = {
      info: () => {},
      warn: () => {},
      debug: () => {},
      trace: () => {},
    };
    encryptionService = new AesGcmCryptoService(
      mockLogger as any,
      configService,
      repository,
    );
    newKeyDerivation = new AesGcmCryptoService(
      mockLogger as any,
      configService,
      {
        findSaltByUserId: async (userId: string) => ({
          ...(await repository.findSaltByUserId(userId)),
          key_check: null,
        }),
      } as any,
    );
  });

  afterAll(() => {
    // Leave local Supabase running; tests should not stop shared services.
  });

  it('rekeys encrypted data with a new client key', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);

    const templateId = randomUUID();
    const budgetId = randomUUID();
    const budgetLineId = randomUUID();
    const transactionId = randomUUID();
    const templateLineId = randomUUID();
    const savingsGoalId = randomUUID();
    const nullableSavingsGoalId = randomUUID();

    try {
      await adminClient.from('template').insert({
        id: templateId,
        user_id: userId,
        name: 'Integration Template',
        is_default: false,
      });

      await adminClient.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month: 2,
        year: 2026,
        description: 'Integration Budget',
        ending_balance: null,
      });

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

      const oldEncrypted = {
        budgetLine: encryptionService.encryptAmount(150, oldDek),
        transaction: encryptionService.encryptAmount(75, oldDek),
        templateLine: encryptionService.encryptAmount(45, oldDek),
        savingsGoal: encryptionService.encryptAmount(500, oldDek),
        monthlyBudget: encryptionService.encryptAmount(250, oldDek),
      };

      const { error: blError } = await adminClient.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Budget line',
        amount: oldEncrypted.budgetLine,
        kind: 'expense',
        recurrence: 'fixed',
        is_manually_adjusted: false,
      });
      if (blError) throw blError;

      const { error: txError } = await adminClient.from('transaction').insert({
        id: transactionId,
        budget_id: budgetId,
        name: 'Transaction',
        amount: oldEncrypted.transaction,
        kind: 'expense',
        transaction_date: '2026-02-15',
      });
      if (txError) throw txError;

      const { error: tlError } = await adminClient
        .from('template_line')
        .insert({
          id: templateLineId,
          template_id: templateId,
          name: 'Template line',
          amount: oldEncrypted.templateLine,
          kind: 'expense',
          recurrence: 'one_off',
        });
      if (tlError) throw tlError;

      const { error: sgError } = await adminClient.from('savings_goal').insert({
        id: savingsGoalId,
        user_id: userId,
        name: 'Savings goal',
        priority: 'HIGH',
        status: 'ACTIVE',
        target_amount: oldEncrypted.savingsGoal,
        target_date: '2026-12-31',
      });
      if (sgError) throw sgError;
      const { error: nullableSgError } = await adminClient
        .from('savings_goal')
        .insert({
          id: nullableSavingsGoalId,
          user_id: userId,
          name: 'Savings goal without target',
          status: 'ACTIVE',
          target_amount: null,
          target_date: '2026-12-31',
        });
      if (nullableSgError) throw nullableSgError;

      const { data: nullableSavingsGoalBefore } = await adminClient
        .from('savings_goal')
        .select('target_amount')
        .eq('id', nullableSavingsGoalId)
        .single();
      expect(nullableSavingsGoalBefore?.target_amount).toBeNull();

      await adminClient
        .from('monthly_budget')
        .update({
          ending_balance: oldEncrypted.monthlyBudget,
        })
        .eq('id', budgetId);

      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      await encryptionService.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        adminClient,
      );

      const { data: budgetLine } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();
      const { data: transaction } = await adminClient
        .from('transaction')
        .select('amount')
        .eq('id', transactionId)
        .single();
      const { data: templateLine } = await adminClient
        .from('template_line')
        .select('amount')
        .eq('id', templateLineId)
        .single();
      const { data: savingsGoal } = await adminClient
        .from('savings_goal')
        .select('target_amount')
        .eq('id', savingsGoalId)
        .single();
      const { data: monthlyBudget } = await adminClient
        .from('monthly_budget')
        .select('ending_balance')
        .eq('id', budgetId)
        .single();
      const { data: nullableSavingsGoalAfter } = await adminClient
        .from('savings_goal')
        .select('target_amount')
        .eq('id', nullableSavingsGoalId)
        .single();

      expect(budgetLine?.amount).toBeTruthy();
      expect(transaction?.amount).toBeTruthy();
      expect(templateLine?.amount).toBeTruthy();
      expect(savingsGoal?.target_amount).toBeTruthy();
      expect(monthlyBudget?.ending_balance).toBeTruthy();
      expect(nullableSavingsGoalAfter?.target_amount).toBeNull();

      expect(encryptionService.decryptAmount(budgetLine!.amount!, newDek)).toBe(
        150,
      );
      expect(
        encryptionService.decryptAmount(transaction!.amount!, newDek),
      ).toBe(75);
      expect(
        encryptionService.decryptAmount(templateLine!.amount!, newDek),
      ).toBe(45);
      expect(
        encryptionService.decryptAmount(savingsGoal!.target_amount!, newDek),
      ).toBe(500);
      expect(
        encryptionService.decryptAmount(monthlyBudget!.ending_balance!, newDek),
      ).toBe(250);
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });

  it('rekeys asset snapshots atomically with the new key check', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);
    const categoryId = randomUUID();
    const assetId = randomUUID();
    const snapshotIds = [randomUUID(), randomUUID()];

    try {
      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

      await adminClient
        .from('asset_category')
        .insert({ id: categoryId, user_id: userId, name: 'Prêts' })
        .throwOnError();
      await adminClient
        .from('asset')
        .insert({
          id: assetId,
          user_id: userId,
          category_id: categoryId,
          name: 'Crédit voiture',
          currency: 'CHF',
          direction: 'owe',
        })
        .throwOnError();
      await adminClient
        .from('asset_snapshot')
        .insert([
          {
            id: snapshotIds[0]!,
            user_id: userId,
            asset_id: assetId,
            value: encryptionService.encryptAmount(12_000, oldDek),
            recorded_at: '2026-10-01T00:00:00Z',
          },
          {
            id: snapshotIds[1]!,
            user_id: userId,
            asset_id: assetId,
            value: encryptionService.encryptAmount(-250.75, oldDek),
            recorded_at: '2026-11-01T00:00:00Z',
          },
        ])
        .throwOnError();

      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      const keyCheck = await encryptionService.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        adminClient,
      );

      const { data: snapshots } = await adminClient
        .from('asset_snapshot')
        .select('id, value')
        .eq('asset_id', assetId)
        .order('recorded_at', { ascending: true })
        .throwOnError();
      expect(snapshots?.map((row) => row.id)).toEqual(snapshotIds);
      expect(
        snapshots?.map((row) =>
          encryptionService.decryptAmount(row.value, newDek),
        ),
      ).toEqual([12_000, -250.75]);

      const keyState = await getUserEncryptionKeyState(adminClient, userId);
      expect(keyState.key_check).toBe(keyCheck);
    } finally {
      await adminClient
        .from('user_encryption_key')
        .delete()
        .eq('user_id', userId);
      await adminClient.auth.admin.deleteUser(userId);
    }
  });

  it('rekeys asset transfers, even one whose two accounts are deleted', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);
    const categoryId = randomUUID();
    const [courantId, revolutId, chantierId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const [keptTransferId, orphanTransferId] = [randomUUID(), randomUUID()];

    try {
      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

      await adminClient
        .from('asset_category')
        .insert({ id: categoryId, user_id: userId, name: 'Comptes' })
        .throwOnError();
      await adminClient
        .from('asset')
        .insert(
          [
            [courantId, 'Compte courant'],
            [revolutId, 'Revolut'],
            [chantierId, 'Chantier Dupont'],
          ].map(([id, name]) => ({
            id: id!,
            user_id: userId,
            category_id: categoryId,
            name: name!,
            currency: 'CHF',
            direction: 'own',
          })),
        )
        .throwOnError();
      await adminClient
        .from('asset_transfer')
        .insert([
          {
            id: keptTransferId,
            user_id: userId,
            from_asset_id: courantId,
            to_asset_id: revolutId,
            amount: encryptionService.encryptAmount(600, oldDek),
            transferred_at: '2026-11-12T08:00:00Z',
          },
          {
            id: orphanTransferId,
            user_id: userId,
            from_asset_id: courantId,
            to_asset_id: chantierId,
            amount: encryptionService.encryptAmount(3_000.5, oldDek),
            transferred_at: '2026-11-10T08:00:00Z',
          },
        ])
        .throwOnError();
      await adminClient
        .from('asset')
        .delete()
        .in('id', [courantId, chantierId])
        .throwOnError();

      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      await encryptionService.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        adminClient,
      );

      const { data: transfers } = await adminClient
        .from('asset_transfer')
        .select('id, from_asset_id, to_asset_id, amount')
        .eq('user_id', userId)
        .order('transferred_at', { ascending: false })
        .throwOnError();
      expect(
        transfers?.map((row) => [
          row.id,
          row.from_asset_id,
          row.to_asset_id,
          encryptionService.decryptAmount(row.amount, newDek),
        ]),
      ).toEqual([
        [keptTransferId, null, revolutId, 600],
        [orphanTransferId, null, null, 3_000.5],
      ]);
    } finally {
      await adminClient
        .from('user_encryption_key')
        .delete()
        .eq('user_id', userId);
      await adminClient.auth.admin.deleteUser(userId);
    }
  });

  it('fails strictly and leaves data unchanged when encrypted payload does not match old key', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);

    const templateId = randomUUID();
    const budgetId = randomUUID();
    const budgetLineId = randomUUID();
    const transactionId = randomUUID();

    try {
      await adminClient.from('template').insert({
        id: templateId,
        user_id: userId,
        name: 'Strict Failure Template',
        is_default: false,
      });

      await adminClient.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month: 7,
        year: 2026,
        description: 'Strict Failure Budget',
      });

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const wrongDek = Buffer.from('dd'.repeat(32), 'hex');
      const ciphertextWithWrongKey = encryptionService.encryptAmount(
        999,
        wrongDek,
      );

      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
      const validEncryptedTx = encryptionService.encryptAmount(222, oldDek);

      const { error: blError2 } = await adminClient.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Corrupted encrypted line',
        amount: ciphertextWithWrongKey,
        kind: 'expense',
        recurrence: 'fixed',
        is_manually_adjusted: false,
      });
      if (blError2) throw blError2;

      const { error: txError2 } = await adminClient.from('transaction').insert({
        id: transactionId,
        budget_id: budgetId,
        name: 'Should remain untouched',
        amount: validEncryptedTx,
        kind: 'expense',
        transaction_date: '2026-07-20',
      });
      if (txError2) throw txError2;

      const { data: lineBefore } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();
      const { data: txBefore } = await adminClient
        .from('transaction')
        .select('amount')
        .eq('id', transactionId)
        .single();

      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      await expect(
        encryptionService.reEncryptAllUserData(
          userId,
          oldDek,
          newDek,
          adminClient,
        ),
      ).rejects.toThrow();

      const { data: lineAfter } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();
      const { data: txAfter } = await adminClient
        .from('transaction')
        .select('amount')
        .eq('id', transactionId)
        .single();

      expect(lineBefore).toBeTruthy();
      expect(txBefore).toBeTruthy();
      expect(lineAfter).toBeTruthy();
      expect(txAfter).toBeTruthy();

      expect(lineAfter!.amount).toBe(lineBefore!.amount);
      expect(txAfter!.amount).toBe(txBefore!.amount);
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });

  it('recovers data with existing salt so new client key works after recovery', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);

    const templateId = randomUUID();
    const budgetId = randomUUID();
    const budgetLineId = randomUUID();

    try {
      await adminClient.from('template').insert({
        id: templateId,
        user_id: userId,
        name: 'Recovery Template',
        is_default: false,
      });

      await adminClient.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month: 3,
        year: 2026,
        description: 'Recovery Budget',
      });

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const recoveredClientKey = Buffer.from(RECOVERED_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek, recoveryKey } = await initializeTestVault(
        userId,
        oldClientKey,
      );
      const afterSetupState = await getUserEncryptionKeyState(
        adminClient,
        userId,
      );
      const encryptedBeforeRecover = encryptionService.encryptAmount(
        321.45,
        oldDek,
      );

      const { error: blError3 } = await adminClient.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Recovered line',
        amount: encryptedBeforeRecover,
        kind: 'expense',
        recurrence: 'fixed',
        is_manually_adjusted: false,
      });
      if (blError3) throw blError3;

      expect(afterSetupState.wrapped_dek).toBeTruthy();

      await encryptionService.recoverWithKey(
        userId,
        recoveryKey,
        recoveredClientKey,
        adminClient,
      );

      const afterRecoverState = await getUserEncryptionKeyState(
        adminClient,
        userId,
      );
      const { data: lineAfterRecover } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();

      expect(afterRecoverState.salt).toBe(afterSetupState.salt);
      expect(afterRecoverState.wrapped_dek).toBeTruthy();
      expect(afterRecoverState.wrapped_dek).not.toBe(
        afterSetupState.wrapped_dek,
      );
      expect(lineAfterRecover?.amount).toBeTruthy();
      expect(lineAfterRecover?.amount).not.toBe(encryptedBeforeRecover);

      const recoveredDek = await encryptionService.getUserDEK(
        userId,
        recoveredClientKey,
      );
      expect(
        encryptionService.decryptAmount(
          lineAfterRecover!.amount!,
          recoveredDek,
        ),
      ).toBe(321.45);

      expect(() =>
        encryptionService.decryptAmount(lineAfterRecover!.amount!, oldDek),
      ).toThrow();
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });

  it('does not mutate encrypted data or key rows when recovery key is invalid', async () => {
    if (!hasSupabase) return;

    const { id: userId } = await createTestUser(adminClient);

    const templateId = randomUUID();
    const budgetId = randomUUID();
    const budgetLineId = randomUUID();

    try {
      await adminClient.from('template').insert({
        id: templateId,
        user_id: userId,
        name: 'Invalid Recovery Template',
        is_default: false,
      });

      await adminClient.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month: 4,
        year: 2026,
        description: 'Invalid Recovery Budget',
      });

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
      const encryptedAmount = encryptionService.encryptAmount(89.5, oldDek);

      const { error: blError4 } = await adminClient.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Protected line',
        amount: encryptedAmount,
        kind: 'expense',
        recurrence: 'fixed',
        is_manually_adjusted: false,
      });
      if (blError4) throw blError4;

      const invalidRecoveryKey =
        encryptionService.generateRecoveryKey().formatted;
      const keyStateBefore = await getUserEncryptionKeyState(
        adminClient,
        userId,
      );
      const { data: rowBefore } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();

      try {
        await encryptionService.recoverWithKey(
          userId,
          invalidRecoveryKey,
          newClientKey,
          adminClient,
        );
        expect.unreachable('recoverWithKey should reject invalid recovery key');
      } catch {
        // expected
      }

      const keyStateAfter = await getUserEncryptionKeyState(
        adminClient,
        userId,
      );
      const { data: rowAfter } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();

      expect(keyStateAfter.salt).toBe(keyStateBefore.salt);
      expect(keyStateAfter.wrapped_dek).toBe(keyStateBefore.wrapped_dek);
      expect(keyStateAfter.key_check).toBe(keyStateBefore.key_check);
      expect(rowAfter?.amount).toBe(rowBefore!.amount);
      expect(encryptionService.decryptAmount(rowAfter!.amount!, oldDek)).toBe(
        89.5,
      );
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });

  it('atomically updates key_check during rekey via authenticated client', async () => {
    if (!hasSupabase) return;

    const email = `encryption-auth-it-${Date.now()}@test.local`;
    const password = 'test-password-123';
    const { data: created, error: createErr } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
    if (createErr || !created?.user) {
      throw new Error(
        `Failed to create test user: ${createErr?.message ?? 'unknown'}`,
      );
    }
    const userId = created.user.id;

    const templateId = randomUUID();
    const budgetId = randomUUID();
    const budgetLineId = randomUUID();

    try {
      await adminClient.from('template').insert({
        id: templateId,
        user_id: userId,
        name: 'Auth Key Check Template',
        is_default: false,
      });

      await adminClient.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month: 8,
        year: 2026,
        description: 'Auth Key Check Budget',
      });

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

      // Verify the source vault is configured before rekey
      const stateBefore = await getUserEncryptionKeyState(adminClient, userId);
      expect(stateBefore.key_check).toBeTruthy();

      const encryptedBudgetLine = encryptionService.encryptAmount(42, oldDek);
      const { error: blError5 } = await adminClient.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Auth key check line',
        amount: encryptedBudgetLine,
        kind: 'expense',
        recurrence: 'fixed',
        is_manually_adjusted: false,
      });
      if (blError5) throw blError5;

      // Sign in to get an authenticated client
      const authClient = createClient<Database>(
        supabaseEnv.apiUrl,
        supabaseEnv.anonKey,
      );
      const { error: signInErr } = await authClient.auth.signInWithPassword({
        email,
        password,
      });
      if (signInErr) {
        throw new Error(`Failed to sign in: ${signInErr.message}`);
      }

      // Rekey via authenticated client (same path as production)
      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      await encryptionService.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        authClient as unknown as SupabaseClient<Database>,
      );

      // Verify key_check was atomically set by the RPC
      const keyState = await getUserEncryptionKeyState(adminClient, userId);
      expect(keyState.key_check).toBeTruthy();
      expect(keyState.key_check).not.toBe(stateBefore.key_check);

      // Verify key_check validates against new DEK (not old DEK)
      expect(
        encryptionService.validateKeyCheck(keyState.key_check!, newDek),
      ).toBe(true);
      expect(
        encryptionService.validateKeyCheck(keyState.key_check!, oldDek),
      ).toBe(false);

      // Verify data was re-encrypted with new DEK
      const { data: budgetLine } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineId)
        .single();
      expect(encryptionService.decryptAmount(budgetLine!.amount!, newDek)).toBe(
        42,
      );
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });

  it('rekeys every row when encrypted data exceeds the PostgREST response limit', async () => {
    if (!hasSupabase) return;

    const { id: userId, email } = await createTestUser(adminClient);
    const templateId = randomUUID();
    const budgetId = randomUUID();
    const idPrefix = randomUUID().slice(0, 8);
    const budgetLineIds = Array.from(
      { length: 1_001 },
      (_, index) =>
        `${idPrefix}-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
    );

    try {
      const { error: templateError } = await adminClient
        .from('template')
        .insert({
          id: templateId,
          user_id: userId,
          name: 'Pagination rekey template',
          is_default: false,
        });
      if (templateError) throw templateError;

      const { error: budgetError } = await adminClient
        .from('monthly_budget')
        .insert({
          id: budgetId,
          user_id: userId,
          template_id: templateId,
          month: 9,
          year: 2026,
          description: 'Pagination rekey budget',
        });
      if (budgetError) throw budgetError;

      const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
      const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
      const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
      const encryptedAmount = encryptionService.encryptAmount(42, oldDek);
      const { error: linesError } = await adminClient
        .from('budget_line')
        .insert(
          budgetLineIds.map((id) => ({
            id,
            budget_id: budgetId,
            name: 'Pagination rekey line',
            amount: encryptedAmount,
            kind: 'expense' as const,
            recurrence: 'fixed' as const,
            is_manually_adjusted: false,
          })),
        );
      if (linesError) throw linesError;

      const authClient = createClient<Database>(
        supabaseEnv.apiUrl,
        supabaseEnv.anonKey,
      );
      const { error: signInError } = await authClient.auth.signInWithPassword({
        email,
        password: 'test-password-123',
      });
      if (signInError) throw signInError;

      const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
      await encryptionService.reEncryptAllUserData(
        userId,
        oldDek,
        newDek,
        authClient as unknown as SupabaseClient<Database>,
      );

      const { count, error: countError } = await adminClient
        .from('budget_line')
        .select('id', { count: 'exact', head: true })
        .eq('budget_id', budgetId);
      if (countError) throw countError;
      expect(count).toBe(1_001);

      const { data: sentinel, error: sentinelError } = await adminClient
        .from('budget_line')
        .select('amount')
        .eq('id', budgetLineIds[1_000]!)
        .single();
      if (sentinelError) throw sentinelError;
      expect(encryptionService.decryptAmount(sentinel.amount!, newDek)).toBe(
        42,
      );
      expect(() =>
        encryptionService.decryptAmount(sentinel.amount!, oldDek),
      ).toThrow();

      const keyState = await getUserEncryptionKeyState(adminClient, userId);
      expect(
        encryptionService.validateKeyCheck(keyState.key_check!, newDek),
      ).toBe(true);
      expect(
        encryptionService.validateKeyCheck(keyState.key_check!, oldDek),
      ).toBe(false);
    } finally {
      await cleanupUserData(adminClient, { userId, budgetId, templateId });
    }
  });
});

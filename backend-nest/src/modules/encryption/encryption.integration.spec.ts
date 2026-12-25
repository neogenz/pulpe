import { beforeAll, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseEncryptionKeyRepository } from './infrastructure/persistence/supabase-encryption-key.repository';
import { AesGcmCryptoService } from './infrastructure/crypto/aes-gcm.crypto-service';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';

const TEST_MASTER_KEY = '11'.repeat(32);
const OLD_CLIENT_KEY_HEX = 'aa'.repeat(32);
const NEW_CLIENT_KEY_HEX = 'bb'.repeat(32);
const RECOVERED_CLIENT_KEY_HEX = 'cc'.repeat(32);

describeWithDatabase('Encryption integration (local Supabase)', (db) => {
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
      db.admin,
    );
    return {
      dek: await encryptionService.ensureUserDEK(userId, clientKey),
      recoveryKey: formatted,
    };
  }

  const encryptionKeyOf = (userId: string) =>
    ok(
      db.admin
        .from('user_encryption_key')
        .select('salt, wrapped_dek, key_check')
        .eq('user_id', userId)
        .single(),
    );

  /** A budget of that month in 2026, with the template it needs. */
  async function seedBudget(userId: string, month: number) {
    const templateId = randomUUID();
    const budgetId = randomUUID();
    await ok(
      db.admin
        .from('template')
        .insert({ id: templateId, user_id: userId, name: 'Encryption' }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: userId,
        template_id: templateId,
        month,
        year: 2026,
        description: 'Encryption',
      }),
    );
    return { templateId, budgetId };
  }

  const lineOf = (id: string, budgetId: string, amount: string) => ({
    id,
    budget_id: budgetId,
    name: 'Encrypted line',
    amount,
    kind: 'expense' as const,
    recurrence: 'fixed' as const,
    is_manually_adjusted: false,
  });

  async function amountOf(
    table: 'budget_line' | 'transaction' | 'template_line',
    id: string,
  ): Promise<string> {
    const row = await ok(
      db.admin.from(table).select('amount').eq('id', id).single(),
    );
    return row.amount!;
  }

  beforeAll(async () => {
    const config = {
      get: (key: string) =>
        ({
          SUPABASE_URL: db.env.apiUrl,
          SUPABASE_ANON_KEY: db.env.anonKey,
          SUPABASE_SERVICE_ROLE_KEY: db.env.serviceRoleKey,
          ENCRYPTION_MASTER_KEY: TEST_MASTER_KEY,
        })[key],
    } as ConfigService;
    const repository = new SupabaseEncryptionKeyRepository(
      new SupabaseService(config),
    );
    const logger = createMockPinoLogger();
    encryptionService = new AesGcmCryptoService(logger, config, repository);
    newKeyDerivation = new AesGcmCryptoService(
      logger,
      config,
      doubleOf<SupabaseEncryptionKeyRepository>({
        findSaltByUserId: async (userId) => ({
          ...(await repository.findSaltByUserId(userId))!,
          key_check: null,
        }),
      }),
    );
  });

  // A ciphertext must reach the foreign key check: a numeric amount column refuses it earlier.
  it('stores amounts as text', async () => {
    const { error } = await db.admin
      .from('budget_line')
      .insert(lineOf(randomUUID(), randomUUID(), 'not-a-number'));
    expect(error?.code).toBe('23503');
  });

  it('rekeys encrypted data with a new client key', async () => {
    const { id: userId } = await db.user();

    const budgetLineId = randomUUID();
    const transactionId = randomUUID();
    const templateLineId = randomUUID();
    const savingsGoalId = randomUUID();
    const nullableSavingsGoalId = randomUUID();

    const { templateId, budgetId } = await seedBudget(userId, 2);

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

    await ok(
      db.admin
        .from('budget_line')
        .insert(lineOf(budgetLineId, budgetId, oldEncrypted.budgetLine)),
    );

    await ok(
      db.admin.from('transaction').insert({
        id: transactionId,
        budget_id: budgetId,
        name: 'Transaction',
        amount: oldEncrypted.transaction,
        kind: 'expense',
        transaction_date: '2026-02-15',
      }),
    );

    await ok(
      db.admin.from('template_line').insert({
        id: templateLineId,
        template_id: templateId,
        name: 'Template line',
        amount: oldEncrypted.templateLine,
        kind: 'expense',
        recurrence: 'one_off',
      }),
    );

    await ok(
      db.admin.from('savings_goal').insert({
        id: savingsGoalId,
        user_id: userId,
        name: 'Savings goal',
        priority: 'HIGH',
        status: 'ACTIVE',
        target_amount: oldEncrypted.savingsGoal,
        target_date: '2026-12-31',
      }),
    );
    await ok(
      db.admin.from('savings_goal').insert({
        id: nullableSavingsGoalId,
        user_id: userId,
        name: 'Savings goal without target',
        status: 'ACTIVE',
        target_amount: null,
        target_date: '2026-12-31',
      }),
    );

    const { data: nullableSavingsGoalBefore } = await db.admin
      .from('savings_goal')
      .select('target_amount')
      .eq('id', nullableSavingsGoalId)
      .single();
    expect(nullableSavingsGoalBefore?.target_amount).toBeNull();

    await db.admin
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
      db.admin,
    );

    const budgetLine = await amountOf('budget_line', budgetLineId);
    const transaction = await amountOf('transaction', transactionId);
    const templateLine = await amountOf('template_line', templateLineId);
    const { data: savingsGoal } = await db.admin
      .from('savings_goal')
      .select('target_amount')
      .eq('id', savingsGoalId)
      .single();
    const { data: monthlyBudget } = await db.admin
      .from('monthly_budget')
      .select('ending_balance')
      .eq('id', budgetId)
      .single();
    const { data: nullableSavingsGoalAfter } = await db.admin
      .from('savings_goal')
      .select('target_amount')
      .eq('id', nullableSavingsGoalId)
      .single();
    expect(savingsGoal?.target_amount).toBeTruthy();
    expect(monthlyBudget?.ending_balance).toBeTruthy();
    expect(nullableSavingsGoalAfter?.target_amount).toBeNull();

    expect(encryptionService.decryptAmount(budgetLine, newDek)).toBe(150);
    expect(encryptionService.decryptAmount(transaction, newDek)).toBe(75);
    expect(encryptionService.decryptAmount(templateLine, newDek)).toBe(45);
    expect(
      encryptionService.decryptAmount(savingsGoal!.target_amount!, newDek),
    ).toBe(500);
    expect(
      encryptionService.decryptAmount(monthlyBudget!.ending_balance!, newDek),
    ).toBe(250);
  });

  it('rekeys asset snapshots atomically with the new key check', async () => {
    const { id: userId } = await db.user();
    const categoryId = randomUUID();
    const assetId = randomUUID();
    const snapshotIds = [randomUUID(), randomUUID()];

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

    await db.admin
      .from('asset_category')
      .insert({ id: categoryId, user_id: userId, name: 'Prêts' })
      .throwOnError();
    await db.admin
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
    await db.admin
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
      db.admin,
    );

    const { data: snapshots } = await db.admin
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

    const keyState = await encryptionKeyOf(userId);
    expect(keyState.key_check).toBe(keyCheck);
  });

  it('rekeys asset transfers, even one whose two accounts are deleted', async () => {
    const { id: userId } = await db.user();
    const categoryId = randomUUID();
    const [courantId, revolutId, chantierId] = [
      randomUUID(),
      randomUUID(),
      randomUUID(),
    ];
    const [keptTransferId, orphanTransferId] = [randomUUID(), randomUUID()];

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

    await db.admin
      .from('asset_category')
      .insert({ id: categoryId, user_id: userId, name: 'Comptes' })
      .throwOnError();
    await db.admin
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
    await db.admin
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
    await db.admin
      .from('asset')
      .delete()
      .in('id', [courantId, chantierId])
      .throwOnError();

    const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
    await encryptionService.reEncryptAllUserData(
      userId,
      oldDek,
      newDek,
      db.admin,
    );

    const { data: transfers } = await db.admin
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
  });

  it('fails strictly and leaves data unchanged when encrypted payload does not match old key', async () => {
    const { id: userId } = await db.user();

    const budgetLineId = randomUUID();
    const transactionId = randomUUID();

    const { budgetId } = await seedBudget(userId, 7);

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const wrongDek = Buffer.from('dd'.repeat(32), 'hex');
    const ciphertextWithWrongKey = encryptionService.encryptAmount(
      999,
      wrongDek,
    );

    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
    const validEncryptedTx = encryptionService.encryptAmount(222, oldDek);

    await ok(
      db.admin
        .from('budget_line')
        .insert(lineOf(budgetLineId, budgetId, ciphertextWithWrongKey)),
    );

    await ok(
      db.admin.from('transaction').insert({
        id: transactionId,
        budget_id: budgetId,
        name: 'Should remain untouched',
        amount: validEncryptedTx,
        kind: 'expense',
        transaction_date: '2026-07-20',
      }),
    );

    const lineBefore = await amountOf('budget_line', budgetLineId);
    const txBefore = await amountOf('transaction', transactionId);

    const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
    await expect(
      encryptionService.reEncryptAllUserData(userId, oldDek, newDek, db.admin),
    ).rejects.toThrow();

    const lineAfter = await amountOf('budget_line', budgetLineId);
    const txAfter = await amountOf('transaction', transactionId);

    expect(lineAfter).toBe(lineBefore);
    expect(txAfter).toBe(txBefore);
  });

  it('recovers data with existing salt so new client key works after recovery', async () => {
    const { id: userId } = await db.user();

    const budgetLineId = randomUUID();

    const { budgetId } = await seedBudget(userId, 3);

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const recoveredClientKey = Buffer.from(RECOVERED_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek, recoveryKey } = await initializeTestVault(
      userId,
      oldClientKey,
    );
    const afterSetupState = await encryptionKeyOf(userId);
    const encryptedBeforeRecover = encryptionService.encryptAmount(
      321.45,
      oldDek,
    );

    await ok(
      db.admin
        .from('budget_line')
        .insert(lineOf(budgetLineId, budgetId, encryptedBeforeRecover)),
    );

    expect(afterSetupState.wrapped_dek).toBeTruthy();

    await encryptionService.recoverWithKey(
      userId,
      recoveryKey,
      recoveredClientKey,
      db.admin,
    );

    const afterRecoverState = await encryptionKeyOf(userId);
    const lineAfterRecover = await amountOf('budget_line', budgetLineId);

    expect(afterRecoverState.salt).toBe(afterSetupState.salt);
    expect(afterRecoverState.wrapped_dek).toBeTruthy();
    expect(afterRecoverState.wrapped_dek).not.toBe(afterSetupState.wrapped_dek);
    expect(lineAfterRecover).not.toBe(encryptedBeforeRecover);

    const recoveredDek = await encryptionService.getUserDEK(
      userId,
      recoveredClientKey,
    );
    expect(
      encryptionService.decryptAmount(lineAfterRecover, recoveredDek),
    ).toBe(321.45);

    expect(() =>
      encryptionService.decryptAmount(lineAfterRecover, oldDek),
    ).toThrow();
  });

  it('does not mutate encrypted data or key rows when recovery key is invalid', async () => {
    const { id: userId } = await db.user();

    const budgetLineId = randomUUID();

    const { budgetId } = await seedBudget(userId, 4);

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
    const encryptedAmount = encryptionService.encryptAmount(89.5, oldDek);

    await ok(
      db.admin
        .from('budget_line')
        .insert(lineOf(budgetLineId, budgetId, encryptedAmount)),
    );

    const invalidRecoveryKey =
      encryptionService.generateRecoveryKey().formatted;
    const keyStateBefore = await encryptionKeyOf(userId);
    const rowBefore = await amountOf('budget_line', budgetLineId);

    await expect(
      encryptionService.recoverWithKey(
        userId,
        invalidRecoveryKey,
        newClientKey,
        db.admin,
      ),
    ).rejects.toThrow();

    const keyStateAfter = await encryptionKeyOf(userId);
    const rowAfter = await amountOf('budget_line', budgetLineId);

    expect(keyStateAfter.salt).toBe(keyStateBefore.salt);
    expect(keyStateAfter.wrapped_dek).toBe(keyStateBefore.wrapped_dek);
    expect(keyStateAfter.key_check).toBe(keyStateBefore.key_check);
    expect(rowAfter).toBe(rowBefore);
    expect(encryptionService.decryptAmount(rowAfter, oldDek)).toBe(89.5);
  });

  it('atomically updates key_check during rekey via authenticated client', async () => {
    const { id: userId, client } = await db.user();

    const budgetLineId = randomUUID();

    const { budgetId } = await seedBudget(userId, 8);

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);

    // Verify the source vault is configured before rekey
    const stateBefore = await encryptionKeyOf(userId);
    expect(stateBefore.key_check).toBeTruthy();

    const encryptedBudgetLine = encryptionService.encryptAmount(42, oldDek);
    await ok(
      db.admin
        .from('budget_line')
        .insert(lineOf(budgetLineId, budgetId, encryptedBudgetLine)),
    );

    // Rekey via authenticated client (same path as production)
    const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
    await encryptionService.reEncryptAllUserData(
      userId,
      oldDek,
      newDek,
      client,
    );

    // Verify key_check was atomically set by the RPC
    const keyState = await encryptionKeyOf(userId);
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
    const budgetLine = await amountOf('budget_line', budgetLineId);
    expect(encryptionService.decryptAmount(budgetLine, newDek)).toBe(42);
  });

  it('rekeys every row when encrypted data exceeds the PostgREST response limit', async () => {
    const { id: userId, client } = await db.user();
    const idPrefix = randomUUID().slice(0, 8);
    const budgetLineIds = Array.from(
      { length: 1_001 },
      (_, index) =>
        `${idPrefix}-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
    );

    const { budgetId } = await seedBudget(userId, 9);

    const oldClientKey = Buffer.from(OLD_CLIENT_KEY_HEX, 'hex');
    const newClientKey = Buffer.from(NEW_CLIENT_KEY_HEX, 'hex');
    const { dek: oldDek } = await initializeTestVault(userId, oldClientKey);
    const encryptedAmount = encryptionService.encryptAmount(42, oldDek);
    await ok(
      db.admin
        .from('budget_line')
        .insert(
          budgetLineIds.map((id) => lineOf(id, budgetId, encryptedAmount)),
        ),
    );

    const newDek = await newKeyDerivation.getUserDEK(userId, newClientKey);
    await encryptionService.reEncryptAllUserData(
      userId,
      oldDek,
      newDek,
      client,
    );

    const { count, error: countError } = await db.admin
      .from('budget_line')
      .select('id', { count: 'exact', head: true })
      .eq('budget_id', budgetId);
    if (countError) throw countError;
    expect(count).toBe(1_001);

    const { data: sentinel, error: sentinelError } = await db.admin
      .from('budget_line')
      .select('amount')
      .eq('id', budgetLineIds[1_000]!)
      .single();
    if (sentinelError) throw sentinelError;
    expect(encryptionService.decryptAmount(sentinel.amount!, newDek)).toBe(42);
    expect(() =>
      encryptionService.decryptAmount(sentinel.amount!, oldDek),
    ).toThrow();

    const keyState = await encryptionKeyOf(userId);
    expect(
      encryptionService.validateKeyCheck(keyState.key_check!, newDek),
    ).toBe(true);
    expect(
      encryptionService.validateKeyCheck(keyState.key_check!, oldDek),
    ).toBe(false);
  });
});

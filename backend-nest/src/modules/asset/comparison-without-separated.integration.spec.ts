/**
 * PUL-391 (epic PUL-388) what the apps read once a comparison no longer counts
 * separated money, against local Supabase, on the ticket's data set: the 24
 * November, « Compte pro » (default, followed, 5 000), « Chantier Dupont »
 * (separated, 20 000) and « Compte commun » (separated, 3 000), entered on the
 * 10th; November holds Salaire 5 000 checked on the 5th on Compte pro, so its
 * checked balance is 5 000, and an unchecked Loyer 1 500 on Compte pro.
 * Amounts stay opaque (`enc:N`). The cases run in
 * order: each one starts from the state the previous left.
 */
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BudgetFormulas, type TransactionCreate } from 'pulpe-shared';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import type { CacheService } from '@modules/cache/cache.service';
import type { CurrencyService } from '@modules/currency/currency.service';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type {
  AuthenticatedSupabaseClient,
  SupabaseService,
} from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import { ToggleBudgetLineCheckUseCase } from '@modules/budget-line/application/toggle-budget-line-check.use-case';
import type { SavingsGoalWithdrawalPolicyPort } from '@modules/savings-goal/domain/ports/savings-goal-withdrawal-policy.port';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { CreateTransactionUseCase } from '@modules/transaction/application/create-transaction.use-case';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import type { ExchangeRatePort } from './domain/ports/exchange-rate.port';
import { CreateAssetUseCase } from './application/create-asset.use-case';
import { GetAssetBudgetImpactUseCase } from './application/get-asset-budget-impact.use-case';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { RecordAssetSnapshotsUseCase } from './application/record-asset-snapshots.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  ensureUserDEK: async () => Buffer.alloc(32),
  encryptAmount: (amount: number) => `enc:${amount}`,
  decryptAmount: (ciphertext: string) => Number(ciphertext.slice(4)),
  tryDecryptAmount: (ciphertext: string | null) =>
    ciphertext ? Number(ciphertext.slice(4)) : 0,
  prepareAmountData: async (amount: number) => ({ amount: `enc:${amount}` }),
  encryptOptionalAmount: async (amount: number | null | undefined) =>
    amount == null ? null : `enc:${amount}`,
  decryptRowAmountFields: <T extends Record<string, unknown>>(row: T) => ({
    ...row,
    amount: Number(String(row.amount).slice(4)),
    original_amount: null,
  }),
} as unknown as EncryptionPort;
const logger = {
  info: () => {},
  debug: () => {},
  warn: () => {},
  trace: () => {},
} as unknown as InfoLogger;
const cache = { invalidateForUser: async () => {} } as unknown as CacheService;

/** Past months with an unchecked prévision on Compte pro. */
const HISTORY_MONTHS = 36;

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let userId: string;
let authUser: AuthenticatedUser;
const persisted: string[] = [];
let assets: SupabaseAssetRepository;
let budgets: SupabaseBudgetRepository;
let recalculation: RecalculateBudgetBalancesUseCase;
let createAsset: CreateAssetUseCase;
let update: UpdateAssetUseCase;
let impact: GetAssetBudgetImpactUseCase;
let netWorth: GetNetWorthUseCase;
let createTransaction: CreateTransactionUseCase;
let toggleTransaction: ToggleTransactionCheckUseCase;
let toggleLine: ToggleBudgetLineCheckUseCase;
let recordSnapshots: RecordAssetSnapshotsUseCase;

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  comptePro: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  november: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  loyer: crypto.randomUUID(),
};

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

/** Each account's value, sent as `latestValue` by `GET /v1/assets`. */
async function values(): Promise<Record<string, number>> {
  const { assets: list } = await netWorth.execute(authUser);
  return Object.fromEntries(list.map((a) => [a.name, a.value]));
}

async function stored(id: string) {
  return (await assets.findAll()).find((asset) => asset.id === id);
}

/** November's budget side, as the apps sum the month details. */
async function november() {
  const data = await budgets.fetchBudgetData(ids.november);
  const { budgetLines, transactions } = separatedSections(
    data.budgetLines,
    data.transactions,
    data.accounts,
  );
  const { rollover } = BudgetFormulas.calculateRollover(
    await budgets.fetchAllBudgetsForRollover(userId),
    ids.november,
  );
  return {
    available: BudgetFormulas.calculateAllMetrics(
      budgetLines,
      transactions,
      rollover,
    ).remaining,
    checked: BudgetFormulas.calculateRealizedBalance(
      budgetLines,
      transactions,
      rollover,
    ),
  };
}

/** The gap the comparison notes: free, checked now, named by the app. */
function noteGap(accountId?: string | null) {
  const dto: TransactionCreate = {
    budgetId: ids.november,
    name: 'Écart avec mes comptes',
    amount: 60,
    kind: 'expense',
    checkedAt: new Date().toISOString(),
    ...(accountId !== undefined && { accountId }),
  };
  return createTransaction.execute(dto, authUser);
}

async function endingBalances(budgetIds: string[]): Promise<string[]> {
  const { data, error } = await admin
    .from('monthly_budget')
    .select('ending_balance')
    .in('id', budgetIds);
  if (error) throw error;
  return data.map((row) => row.ending_balance ?? 'null');
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `comparison-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  userId = data.user.id;
  const client = createClient<Database>(env.apiUrl, env.anonKey);
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (signInError) throw new Error(`signIn: ${signInError.message}`);
  authUser = {
    id: userId,
    email,
    accessToken: 'token',
    clientKey: Buffer.alloc(32),
  } as AuthenticatedUser;
  const provider = {
    client: client as unknown as AuthenticatedSupabaseClient,
    user: authUser,
  } as AuthenticatedSupabaseProvider;

  const base = {
    user_id: userId,
    category_id: ids.category,
    currency: 'CHF',
    direction: 'own',
    archived_at: null,
  };
  await ok(
    admin
      .from('asset_category')
      .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
  );
  await ok(
    admin.from('asset').insert([
      {
        ...base,
        id: ids.comptePro,
        name: 'Compte pro',
        in_pulpe: true,
        separated_from_budget: false,
      },
      {
        ...base,
        id: ids.chantier,
        name: 'Chantier Dupont',
        in_pulpe: false,
        separated_from_budget: true,
      },
      {
        ...base,
        id: ids.commun,
        name: 'Compte commun',
        in_pulpe: false,
        separated_from_budget: true,
      },
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      [
        [ids.comptePro, 5000],
        [ids.chantier, 20000],
        [ids.commun, 3000],
      ].map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId as string,
        value: `enc:${value}`,
        recorded_at: '2026-11-10T08:00:00Z',
      })),
    ),
  );
  await ok(
    admin.from('template').insert({
      id: ids.template,
      user_id: userId,
      name: 'Mois',
      is_default: false,
    }),
  );
  await ok(
    admin.from('monthly_budget').insert({
      id: ids.november,
      user_id: userId,
      template_id: ids.template,
      month: 11,
      year: 2026,
      description: '',
    }),
  );
  const line = { recurrence: 'fixed' as const, is_manually_adjusted: false };
  await ok(
    admin.from('budget_line').insert([
      {
        ...line,
        id: ids.salaire,
        budget_id: ids.november,
        name: 'Salaire',
        amount: 'enc:5000',
        kind: 'income',
        account_id: ids.comptePro,
        checked_at: '2026-11-05T10:00:00Z',
      },
      {
        ...line,
        id: ids.loyer,
        budget_id: ids.november,
        name: 'Loyer',
        amount: 'enc:1500',
        kind: 'expense',
        account_id: ids.comptePro,
      },
    ]),
  );
  await ok(
    admin
      .from('user_default_account')
      .insert({ user_id: userId, asset_id: ids.comptePro }),
  );

  assets = new SupabaseAssetRepository(provider, encryption, logger);
  budgets = new SupabaseBudgetRepository(provider, encryption);
  recalculation = new RecalculateBudgetBalancesUseCase(budgets, logger);
  const spy = {
    recalculate: (budgetId: string) => recalculation.recalculate(budgetId),
    computeEndingBalances: (
      ...args: Parameters<typeof recalculation.computeEndingBalances>
    ) => recalculation.computeEndingBalances(...args),
    persistEndingBalances: async (
      results: Parameters<typeof recalculation.persistEndingBalances>[0],
    ) => {
      persisted.push(...results.map(({ budgetId }) => budgetId));
      await recalculation.persistEndingBalances(results);
    },
  };
  const transactions = new SupabaseTransactionRepository(
    provider,
    encryption,
    logger,
  );
  createAsset = new CreateAssetUseCase(
    assets,
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    recalculation,
    cache,
    logger,
  );
  update = new UpdateAssetUseCase(assets, cache, spy, logger);
  impact = new GetAssetBudgetImpactUseCase(assets, recalculation, logger);
  netWorth = new GetNetWorthUseCase(
    assets,
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    { getRate: async () => 1 } as unknown as ExchangeRatePort,
    logger,
  );
  createTransaction = new CreateTransactionUseCase(
    transactions,
    cache,
    {
      overrideExchangeRate: async <T>(dto: T) => dto,
    } as unknown as CurrencyService,
    recalculation,
    {} as SavingsGoalWithdrawalPolicyPort,
    new SupabaseUserRepository(provider, {} as SupabaseService, logger),
    logger,
  );
  toggleTransaction = new ToggleTransactionCheckUseCase(
    transactions,
    cache,
    logger,
  );
  toggleLine = new ToggleBudgetLineCheckUseCase(
    new SupabaseBudgetLineRepository(provider, encryption, logger, {} as never),
    cache,
    logger,
  );
  recordSnapshots = new RecordAssetSnapshotsUseCase(assets, logger);

  await recalculation.recalculate(ids.november);
  setSystemTime(new Date('2026-11-24T10:00:00+01:00'));
});

afterAll(async () => {
  setSystemTime();
  if (env) await admin.auth.admin.deleteUser(userId);
});

describe('a comparison that does not count separated money (PUL-391)', () => {
  it('starts as the ticket says: Compte pro 5 000, Chantier 20 000, Compte commun 3 000, checked balance 5 000', async () => {
    if (!env) return;

    expect(await values()).toEqual({
      'Compte pro': 5000,
      'Chantier Dupont': 20000,
      'Compte commun': 3000,
    });
    expect((await november()).checked).toBe(5000);
  });

  it('refuses to follow Chantier or to create a followed separated account, and writes nothing (CA1)', async () => {
    if (!env) return;

    await expect(
      update.execute(ids.chantier, { inPulpe: true }, authUser),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    await expect(
      createAsset.execute(
        {
          name: 'Chantier Martin',
          categoryId: ids.category,
          currency: 'CHF',
          direction: 'own',
          inPulpe: true,
          separatedFromBudget: true,
          value: 1000,
        },
        authUser,
      ),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });

    expect(await stored(ids.chantier)).toMatchObject({ inPulpe: false });
    expect((await assets.findAll()).map((asset) => asset.name).sort()).toEqual([
      'Chantier Dupont',
      'Compte commun',
      'Compte pro',
    ]);
  });

  it('ends a comparison by following Compte pro only: its 5 000 stays (CA9)', async () => {
    if (!env) return;

    await update.execute(ids.comptePro, { inPulpe: true }, authUser);

    expect((await values())['Compte pro']).toBe(5000);
  });

  it('moves Chantier to 15 000, then 12 000, and nothing on the budget side (CA5, CA8)', async () => {
    if (!env) return;

    await createTransaction.execute(
      {
        budgetId: ids.november,
        name: 'Menuisier',
        amount: 5000,
        kind: 'expense',
        accountId: ids.chantier,
        checkedAt: new Date().toISOString(),
      },
      authUser,
    );
    expect((await values())['Chantier Dupont']).toBe(15000);

    const carreleur = await createTransaction.execute(
      {
        budgetId: ids.november,
        name: 'Carreleur',
        amount: 3000,
        kind: 'expense',
        accountId: ids.chantier,
      },
      authUser,
    );
    expect((await values())['Chantier Dupont']).toBe(15000);
    await toggleTransaction.execute(carreleur.id, authUser);

    expect(await values()).toEqual({
      'Compte pro': 5000,
      'Chantier Dupont': 12000,
      'Compte commun': 3000,
    });
    expect((await november()).checked).toBe(5000);
  });

  it('moves Compte pro to 3 500 when its Loyer is checked', async () => {
    if (!env) return;

    await toggleLine.execute(ids.loyer, authUser);
    expect((await values())['Compte pro']).toBe(3500);
    expect((await november()).checked).toBe(3500);

    // Unchecked again, so the next cases start from the ticket's 5 000.
    await toggleLine.execute(ids.loyer, authUser);
    expect((await values())['Compte pro']).toBe(5000);
  });

  it('leaves a gap sent with « Aucun » without account: Compte pro stays 5 000 (CA10, apps v0.67.0)', async () => {
    if (!env) return;
    const before = await november();

    const gap = await noteGap(null);

    expect(gap.accountId).toBeNull();
    expect((await values())['Compte pro']).toBe(5000);
    expect((await november()).available).toBe(before.available - 60);
  });

  it('leaves a gap without account when there is no default account: Compte pro stays 5 000 (CA10)', async () => {
    if (!env) return;
    await ok(admin.from('user_default_account').delete().eq('user_id', userId));

    const gap = await noteGap();
    await ok(
      admin
        .from('user_default_account')
        .insert({ user_id: userId, asset_id: ids.comptePro }),
    );

    expect(gap.accountId).toBeNull();
    expect((await values())['Compte pro']).toBe(5000);
  });

  it('puts the gap of 60 sent without account on Compte pro: 4 940, available −60 (CA10)', async () => {
    if (!env) return;
    const before = await november();

    const gap = await noteGap();

    expect(gap.accountId).toBe(ids.comptePro);
    expect((await values())['Compte pro']).toBe(4940);
    expect((await november()).available).toBe(before.available - 60);
  });

  it('counts the gap once when an app installed before PUL-378 then records the typed 24 940', async () => {
    if (!env) return;

    await recordSnapshots.execute(
      { items: [{ assetId: ids.comptePro, value: 24940 }] },
      authUser,
    );

    expect((await values())['Compte pro']).toBe(24940);
  });

  it(`recomputes ${HISTORY_MONTHS} past months when Compte pro is separated, stops following it, and does not follow it back (CA1)`, async () => {
    if (!env) return;
    const months = Array.from({ length: HISTORY_MONTHS }, (_, index) => {
      // November 2023 to October 2026.
      const rank = 2023 * 12 + 10 + index;
      return {
        id: crypto.randomUUID(),
        month: (rank % 12) + 1,
        year: Math.floor(rank / 12),
      };
    });
    await ok(
      admin.from('monthly_budget').insert(
        months.map(({ id, month, year }) => ({
          id,
          user_id: userId,
          template_id: ids.template,
          month,
          year,
          description: '',
          ending_balance: 'enc:-1500',
        })),
      ),
    );
    await ok(
      admin.from('budget_line').insert(
        months.map(({ id }) => ({
          budget_id: id,
          name: 'Loyer',
          amount: 'enc:1500',
          kind: 'expense' as const,
          recurrence: 'fixed' as const,
          is_manually_adjusted: false,
          account_id: ids.comptePro,
        })),
      ),
    );
    const monthIds = months.map(({ id }) => id);
    persisted.length = 0;

    let start = performance.now();
    const preview = await impact.execute(ids.comptePro, true, authUser);
    const previewMs = performance.now() - start;
    start = performance.now();
    const separated = await update.execute(
      ids.comptePro,
      { separatedFromBudget: true },
      authUser,
    );
    const separateMs = performance.now() - start;
    console.info(
      `PUL-391 measurement, ${HISTORY_MONTHS} months: preview ${previewMs.toFixed(0)} ms, separation ${separateMs.toFixed(0)} ms`,
    );

    // Salaire, Loyer and the gap of 60 in November, one Loyer per past month.
    expect(preview).toMatchObject({
      movementCount: HISTORY_MONTHS + 3,
      firstMonth: { month: 11, year: 2023 },
      lastMonth: { month: 11, year: 2026 },
    });
    expect(separated.inPulpe).toBe(false);
    expect(await stored(ids.comptePro)).toMatchObject({ inPulpe: false });
    expect(persisted.sort()).toEqual([...monthIds, ids.november].sort());
    expect(await endingBalances(monthIds)).toEqual(monthIds.map(() => 'enc:0'));

    const back = await update.execute(
      ids.comptePro,
      { separatedFromBudget: false },
      authUser,
    );

    expect(back.inPulpe).toBe(false);
    expect(await endingBalances(monthIds)).toEqual(
      monthIds.map(() => 'enc:-1500'),
    );
  }, 60_000);
});

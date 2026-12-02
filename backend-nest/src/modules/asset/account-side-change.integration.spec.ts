/**
 * PUL-390 (epic PUL-388) changing the side of an account that already holds
 * movements, against local Supabase, on the ticket's data set: the 12 November,
 * « Compte courant » (default, 5 000) and « Chantier Dupont » (20 000 on the
 * 1st of October) in the budget; October ends on 6 000 (Acompte Dupont 10 000
 * and Bois 4 000, checked), November holds Salaire 6 000 and Carreleur 1 000
 * unchecked, so its available is 11 000. Amounts stay opaque (`enc:N`). The
 * cases run in order: each one starts from the state the previous left.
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
import { BudgetFormulas, isAccountOffered } from 'pulpe-shared';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import { assertAccountChoice } from '@common/utils/side-accounts';
import type { CacheService } from '@modules/cache/cache.service';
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
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { FindTemplateLinesUseCase } from '@modules/budget-template/application/find-template-lines.use-case';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import type { ExchangeRatePort } from './domain/ports/exchange-rate.port';
import { GetAssetHistoryUseCase } from './application/get-asset-history.use-case';
import { GetAssetBudgetImpactUseCase } from './application/get-asset-budget-impact.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';
import { RemoveAssetUseCase } from './application/remove-asset.use-case';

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

const OCTOBER = { month: 10, year: 2026 };
const NOVEMBER = { month: 11, year: 2026 };

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let userId: string;
let authUser: AuthenticatedUser;
let provider: AuthenticatedSupabaseProvider;
const recalculated: string[] = [];
let assets: SupabaseAssetRepository;
let budgets: SupabaseBudgetRepository;
let recalculation: RecalculateBudgetBalancesUseCase;
let impact: GetAssetBudgetImpactUseCase;
let update: UpdateAssetUseCase;
let remove: RemoveAssetUseCase;

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  vide: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
  october: crypto.randomUUID(),
  november: crypto.randomUUID(),
  acompte: crypto.randomUUID(),
  bois: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  carreleur: crypto.randomUUID(),
  reelCarreleur: crypto.randomUUID(),
};

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function endingBalance(budgetId: string): Promise<string | null> {
  const { data, error } = await admin
    .from('monthly_budget')
    .select('ending_balance')
    .eq('id', budgetId)
    .single();
  if (error) throw error;
  return data.ending_balance;
}

/** The movement rows, as stored: a side change must not rewrite any of them. */
async function movementRows(): Promise<unknown[]> {
  const read = async (
    table: 'budget_line' | 'transaction' | 'template_line',
  ) => {
    const { data, error } = await admin.from(table).select('*').order('id');
    if (error) throw error;
    return (data ?? []).filter(
      (row) =>
        ('budget_id' in row &&
          [ids.october, ids.november].some((id) => id === row.budget_id)) ||
        ('template_id' in row && row.template_id === ids.template),
    );
  };
  return [
    await read('budget_line'),
    await read('transaction'),
    await read('template_line'),
  ];
}

/** « Disponible à dépenser » as an installed app sums the month details. */
async function installedAppAvailable(budgetId: string) {
  const data = await budgets.fetchBudgetData(budgetId);
  const { budgetLines, transactions, separatedAccounts } = separatedSections(
    data.budgetLines,
    data.transactions,
    data.accounts,
  );
  const { rollover } = await recalculation.getRollover(budgetId, 1);
  const metrics = BudgetFormulas.calculateAllMetrics(
    budgetLines,
    transactions,
    rollover,
  );
  return { rollover, remaining: metrics.remaining, separatedAccounts };
}

async function history() {
  const useCase = new GetAssetHistoryUseCase(
    assets,
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    { getRate: async () => 1 } as unknown as ExchangeRatePort,
    logger,
  );
  const page = await useCase.execute(ids.chantier, { limit: 10 }, authUser);
  return { value: page.asset.value, projection: page.monthEndProjection };
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `side-change-${crypto.randomUUID()}@test.local`;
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
  provider = {
    client: client as unknown as AuthenticatedSupabaseClient,
    user: authUser,
  } as AuthenticatedSupabaseProvider;

  const base = {
    user_id: userId,
    category_id: ids.category,
    currency: 'CHF',
    direction: 'own',
    in_pulpe: false,
    separated_from_budget: false,
    archived_at: null,
  };
  await ok(
    admin
      .from('asset_category')
      .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
  );
  await ok(
    admin.from('asset').insert([
      { ...base, id: ids.courant, name: 'Compte courant' },
      { ...base, id: ids.chantier, name: 'Chantier Dupont' },
      { ...base, id: ids.vide, name: 'Compte vide' },
      {
        ...base,
        id: ids.ancien,
        name: 'Ancien chantier',
        separated_from_budget: true,
        archived_at: '2026-09-01T00:00:00Z',
      },
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      [
        [ids.courant, 5000],
        [ids.chantier, 20000],
      ].map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId as string,
        value: `enc:${value}`,
        recorded_at: '2026-10-01T08:00:00Z',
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
    admin.from('template_line').insert({
      template_id: ids.template,
      name: 'Assurance chantier',
      amount: 'enc:200',
      kind: 'expense',
      recurrence: 'fixed',
      account_id: ids.chantier,
    }),
  );
  await ok(
    admin.from('monthly_budget').insert(
      [
        [ids.october, 10],
        [ids.november, 11],
      ].map(([id, month]) => ({
        id: id as string,
        user_id: userId,
        template_id: ids.template,
        month: month as number,
        year: 2026,
        description: '',
      })),
    ),
  );
  const line = { recurrence: 'one_off' as const, is_manually_adjusted: false };
  await ok(
    admin.from('budget_line').insert([
      {
        ...line,
        id: ids.acompte,
        budget_id: ids.october,
        name: 'Acompte Dupont',
        amount: 'enc:10000',
        kind: 'income',
        account_id: ids.chantier,
        checked_at: '2026-10-05T10:00:00Z',
      },
      {
        ...line,
        id: ids.bois,
        budget_id: ids.october,
        name: 'Bois',
        amount: 'enc:4000',
        kind: 'expense',
        account_id: ids.chantier,
        checked_at: '2026-10-10T10:00:00Z',
      },
      {
        ...line,
        id: ids.salaire,
        budget_id: ids.november,
        name: 'Salaire',
        amount: 'enc:6000',
        kind: 'income',
        account_id: ids.courant,
      },
      {
        ...line,
        id: ids.carreleur,
        budget_id: ids.november,
        name: 'Carreleur',
        amount: 'enc:1000',
        kind: 'expense',
        account_id: ids.chantier,
      },
    ]),
  );
  // A real attached to Carreleur follows its prévision, even when it stores
  // the same account: it is not counted.
  await ok(
    admin.from('transaction').insert({
      id: ids.reelCarreleur,
      budget_id: ids.november,
      budget_line_id: ids.carreleur,
      account_id: ids.chantier,
      name: 'Acompte carreleur',
      amount: 'enc:300',
      kind: 'expense',
      transaction_date: '2026-11-11',
    }),
  );
  await ok(
    admin
      .from('user_default_account')
      .insert({ user_id: userId, asset_id: ids.courant }),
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
      recalculated.push(...results.map(({ budgetId }) => budgetId));
      await recalculation.persistEndingBalances(results);
    },
  };
  const cache = {
    invalidateForUser: async () => {},
  } as unknown as CacheService;
  impact = new GetAssetBudgetImpactUseCase(assets, recalculation, logger);
  update = new UpdateAssetUseCase(assets, cache, spy, logger);
  remove = new RemoveAssetUseCase(assets, cache, spy, logger);

  await recalculation.recalculate(ids.october);
  await recalculation.recalculate(ids.november);
  recalculated.length = 0;
  // The 12 November: November is the current budget.
  setSystemTime(new Date('2026-11-12T10:00:00+01:00'));
});

afterAll(async () => {
  setSystemTime();
  if (env) await admin.auth.admin.deleteUser(userId);
});

describe('changing the side of an account that holds movements (PUL-390)', () => {
  it('starts as the ticket says: October ends on 6 000, November has 11 000 available', async () => {
    if (!env) return;

    expect(await endingBalance(ids.october)).toBe('enc:6000');
    expect(await installedAppAvailable(ids.november)).toMatchObject({
      rollover: 6000,
      remaining: 11000,
    });
    expect(await history()).toEqual({
      value: 26000,
      projection: { ...NOVEMBER, value: 25000 },
    });
  });

  it('announces 3 movements from October to November and 11 000 to 6 000, and writes nothing (CA1)', async () => {
    if (!env) return;
    const before = await movementRows();

    const result = await impact.execute(ids.chantier, true, authUser);

    expect(result).toEqual({
      movementCount: 3,
      firstMonth: OCTOBER,
      lastMonth: NOVEMBER,
      currentMonth: NOVEMBER,
      available: { before: 11000, after: 6000 },
    });
    expect(await movementRows()).toEqual(before);
    expect(await endingBalance(ids.october)).toBe('enc:6000');
    expect(recalculated).toEqual([]);
  });

  it('moves the three movements, ends October on 0 and leaves 6 000 in November (CA2, CA3, CA6, CA7)', async () => {
    if (!env) return;
    const rowsBefore = await movementRows();
    const historyBefore = await history();

    await update.execute(ids.chantier, { separatedFromBudget: true }, authUser);

    expect(recalculated.sort()).toEqual([ids.november, ids.october].sort());
    expect(await endingBalance(ids.october)).toBe('enc:0');
    const november = await installedAppAvailable(ids.november);
    expect(november.rollover).toBe(0);
    expect(november.remaining).toBe(6000);
    expect(
      november.separatedAccounts.flatMap((section) => [
        ...section.budgetLines.map((l) => l.name),
        ...section.transactions.map((t) => t.name),
      ]),
    ).toEqual(expect.arrayContaining(['Carreleur']));
    const october = await installedAppAvailable(ids.october);
    expect(
      october.separatedAccounts[0].budgetLines.map((l) => l.name).sort(),
    ).toEqual(['Acompte Dupont', 'Bois']);
    expect(await history()).toEqual(historyBefore);
    expect(await movementRows()).toEqual(rowsBefore);

    const templateLines = await new FindTemplateLinesUseCase(
      new SupabaseBudgetTemplateRepository(
        provider,
        encryption,
        logger as never,
      ),
      logger,
    ).execute(ids.template, authUser);
    expect(templateLines.lines).toEqual([]);
    expect(
      templateLines.separatedAccounts.map((s) => [
        s.accountName,
        s.lines.map((l) => l.name),
      ]),
    ).toEqual([['Chantier Dupont', ['Assurance chantier']]]);
  });

  it('keeps the stored « Compte » of a movement offered and accepted after the flip', async () => {
    if (!env) return;

    const accounts = await assets.findAll();

    expect(
      isAccountOffered(
        accounts,
        { list: 'account', selectedId: ids.chantier },
        ids.chantier,
      ),
    ).toBe(true);
    await expect(
      assertAccountChoice(async () => accounts, ids.chantier, ids.chantier, {}),
    ).resolves.toBeUndefined();
  });

  it('announces the way back, then restores the data set (CA4)', async () => {
    if (!env) return;
    recalculated.length = 0;

    const result = await impact.execute(ids.chantier, false, authUser);
    await update.execute(
      ids.chantier,
      { separatedFromBudget: false },
      authUser,
    );

    expect(result).toEqual({
      movementCount: 3,
      firstMonth: OCTOBER,
      lastMonth: NOVEMBER,
      currentMonth: NOVEMBER,
      available: { before: 6000, after: 11000 },
    });
    expect(await endingBalance(ids.october)).toBe('enc:6000');
    expect(await installedAppAvailable(ids.november)).toMatchObject({
      rollover: 6000,
      remaining: 11000,
    });
    expect(await history()).toEqual({
      value: 26000,
      projection: { ...NOVEMBER, value: 25000 },
    });
  });

  it('answers 0 when the requested setting is the stored one, and for an account without movement (CA8)', async () => {
    if (!env) return;
    recalculated.length = 0;

    const same = await impact.execute(ids.chantier, false, authUser);
    const empty = await impact.execute(ids.vide, true, authUser);
    await update.execute(ids.vide, { separatedFromBudget: true }, authUser);

    expect(same.movementCount).toBe(0);
    expect(empty).toEqual({
      movementCount: 0,
      firstMonth: null,
      lastMonth: null,
      currentMonth: NOVEMBER,
      available: null,
    });
    expect(recalculated).toEqual([]);
    expect(
      (await assets.findAll()).find((a) => a.id === ids.vide),
    ).toMatchObject({ separatedFromBudget: true });
  });

  it('refuses to change the side of an archived account and writes nothing (CA9)', async () => {
    if (!env) return;

    await expect(
      update.execute(ids.ancien, { separatedFromBudget: false }, authUser),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(
      (await assets.findAll()).find((a) => a.id === ids.ancien),
    ).toMatchObject({ separatedFromBudget: true });
  });

  it('puts the movements back in the budget with right results when the separated account is deleted (CA10)', async () => {
    if (!env) return;
    await update.execute(ids.chantier, { separatedFromBudget: true }, authUser);
    recalculated.length = 0;

    const result = await impact.execute(ids.chantier, false, authUser);
    await remove.execute(ids.chantier, authUser);

    expect(result).toEqual({
      movementCount: 3,
      firstMonth: OCTOBER,
      lastMonth: NOVEMBER,
      currentMonth: NOVEMBER,
      available: { before: 6000, after: 11000 },
    });
    expect(recalculated.sort()).toEqual([ids.november, ids.october].sort());
    expect(await endingBalance(ids.october)).toBe('enc:6000');
    expect(await installedAppAvailable(ids.november)).toMatchObject({
      rollover: 6000,
      remaining: 11000,
      separatedAccounts: [],
    });
    const { data } = await admin
      .from('budget_line')
      .select('account_id')
      .in('id', [ids.acompte, ids.bois, ids.carreleur]);
    expect(data?.map((row) => row.account_id)).toEqual([null, null, null]);
  });

  it('clears the default account and recalculates when the default account is separated (CA5)', async () => {
    if (!env) return;
    recalculated.length = 0;

    await update.execute(ids.courant, { separatedFromBudget: true }, authUser);

    const users = new SupabaseUserRepository(
      provider,
      {} as SupabaseService,
      logger,
    );
    expect(await users.findDefaultAccountId()).toBeNull();
    expect(recalculated).toEqual([ids.november]);
    // Salaire left the budget: only Carreleur remains in November.
    expect(await endingBalance(ids.november)).toBe('enc:-1000');
  });
});

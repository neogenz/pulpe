/**
 * Decision D of PUL-391 against local Supabase: the comparison of November
 * reads what is left to point on the separated accounts in the months before.
 * Chantier Dupont (separated, 20 000 on the 1st of October) holds in October
 * « Carreleur » 3 000 unchecked and the prévision « Peintre » 1 000; the
 * archived « Ancien chantier » holds in September a checked prévision « Bois »
 * with an unchecked real. Amounts stay opaque (`enc:N`). The cases run in
 * order: each one starts from the state the previous left.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { earlierSeparatedMovementsResponseSchema } from 'pulpe-shared';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import type { CacheService } from '@modules/cache/cache.service';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import type { ExchangeRatePort } from '@modules/asset/domain/ports/exchange-rate.port';
import { GetNetWorthUseCase } from '@modules/asset/application/get-net-worth.use-case';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import { SupabaseBudgetLineSpreadReader } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line-spread.reader';
import { ToggleBudgetLineCheckUseCase } from '@modules/budget-line/application/toggle-budget-line-check.use-case';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import { BudgetMapper } from './infrastructure/mappers/budget.mapper';
import { ListEarlierSeparatedMovementsUseCase } from './application/list-earlier-separated-movements.use-case';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  encryptAmount: (amount: number) => `enc:${amount}`,
  decryptAmount: (ciphertext: string) => Number(ciphertext.slice(4)),
  tryDecryptAmount: (ciphertext: string | null) =>
    ciphertext ? Number(ciphertext.slice(4)) : 0,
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

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let userId: string;
let otherUserId: string;
let authUser: AuthenticatedUser;
let earlier: ListEarlierSeparatedMovementsUseCase;
let netWorth: GetNetWorthUseCase;
let toggleMovement: ToggleTransactionCheckUseCase;
let togglePrevision: ToggleBudgetLineCheckUseCase;

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
  september: crypto.randomUUID(),
  october: crypto.randomUUID(),
  november: crypto.randomUUID(),
  december: crypto.randomUUID(),
  otherBudget: crypto.randomUUID(),
  peintre: crypto.randomUUID(),
  bois: crypto.randomUUID(),
  carreleur: crypto.randomUUID(),
};

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function createUser(prefix: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email: `${prefix}-${crypto.randomUUID()}@test.local`,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  return data.user.id;
}

/** `GET /v1/budgets/:id/earlier-separated-movements` as the controller maps it. */
async function earlierMonths(budgetId: string) {
  const response = new BudgetMapper().toEarlierSeparatedMovementsResponse(
    await earlier.execute(budgetId, authUser),
  );
  return earlierSeparatedMovementsResponseSchema.parse(response).data;
}

/** What each month offers, by account name and movement name. */
async function offered(budgetId: string) {
  return (await earlierMonths(budgetId)).map((month) => [
    `${month.month}/${month.year}`,
    month.separatedAccounts.map((section) => [
      section.accountName,
      section.budgetLines.map((line) => line.name),
      section.transactions.map((movement) => movement.name),
    ]),
  ]);
}

async function chantierValue(): Promise<number | undefined> {
  const { assets } = await netWorth.execute(authUser);
  return assets.find((asset) => asset.id === ids.chantier)?.value;
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `earlier-separated-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  userId = data.user.id;
  otherUserId = await createUser('earlier-separated-other');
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
      {
        ...base,
        id: ids.chantier,
        name: 'Chantier Dupont',
        separated_from_budget: true,
      },
      {
        ...base,
        id: ids.ancien,
        name: 'Ancien chantier',
        separated_from_budget: true,
        archived_at: '2026-10-20T00:00:00Z',
      },
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      [
        [ids.courant, 5000],
        [ids.chantier, 20000],
        [ids.ancien, 0],
      ].map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId as string,
        value: `enc:${value}`,
        recorded_at: '2026-10-01T08:00:00Z',
      })),
    ),
  );
  for (const [owner, template] of [
    [userId, ids.template],
    [otherUserId, crypto.randomUUID()],
  ]) {
    await ok(
      admin.from('template').insert({
        id: template,
        user_id: owner,
        name: 'Mois',
        is_default: false,
      }),
    );
  }
  const { data: otherTemplate } = await admin
    .from('template')
    .select('id')
    .eq('user_id', otherUserId)
    .single();
  await ok(
    admin.from('monthly_budget').insert([
      ...(
        [
          [ids.september, 9],
          [ids.october, 10],
          [ids.november, 11],
          [ids.december, 12],
        ] as const
      ).map(([id, month]) => ({
        id,
        user_id: userId,
        template_id: ids.template,
        month,
        year: 2026,
        description: '',
      })),
      {
        id: ids.otherBudget,
        user_id: otherUserId,
        template_id: otherTemplate!.id,
        month: 11,
        year: 2026,
        description: '',
      },
    ]),
  );
  const line = { recurrence: 'one_off' as const, is_manually_adjusted: false };
  await ok(
    admin.from('budget_line').insert([
      {
        ...line,
        id: ids.peintre,
        budget_id: ids.october,
        name: 'Peintre',
        amount: 'enc:1000',
        kind: 'expense',
        account_id: ids.chantier,
      },
      {
        ...line,
        id: ids.bois,
        budget_id: ids.september,
        name: 'Bois',
        amount: 'enc:400',
        kind: 'expense',
        account_id: ids.ancien,
        checked_at: '2026-09-10T10:00:00Z',
      },
    ]),
  );
  const movement = (
    budgetId: string,
    name: string,
    accountId: string | null,
    checkedAt: string | null = null,
  ) => ({
    id: crypto.randomUUID(),
    budget_id: budgetId,
    account_id: accountId,
    name,
    amount: 'enc:50',
    kind: 'expense' as const,
    transaction_date: '2026-10-15',
    checked_at: checkedAt,
  });
  await ok(
    admin.from('transaction').insert([
      {
        ...movement(ids.october, 'Carreleur', ids.chantier),
        id: ids.carreleur,
        amount: 'enc:3000',
      },
      movement(ids.october, 'Courses', ids.courant),
      movement(ids.november, 'Électricien', ids.chantier),
      movement(ids.december, 'Plombier', ids.chantier),
      movement(ids.september, 'Vis', ids.ancien, '2026-09-12T10:00:00Z'),
      {
        ...movement(ids.september, 'Planches', null),
        budget_line_id: ids.bois,
      },
    ]),
  );

  const budgets = new SupabaseBudgetRepository(provider, encryption);
  earlier = new ListEarlierSeparatedMovementsUseCase(budgets, logger);
  netWorth = new GetNetWorthUseCase(
    new SupabaseAssetRepository(provider, encryption, logger),
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    { getRate: async () => 1 } as unknown as ExchangeRatePort,
    logger,
  );
  toggleMovement = new ToggleTransactionCheckUseCase(
    new SupabaseTransactionRepository(provider, encryption, logger),
    cache,
    logger,
  );
  togglePrevision = new ToggleBudgetLineCheckUseCase(
    new SupabaseBudgetLineRepository(
      provider,
      encryption,
      logger,
      new SupabaseBudgetLineSpreadReader(provider, encryption),
    ),
    cache,
    logger,
  );
});

afterAll(async () => {
  if (!env) return;
  await admin.auth.admin.deleteUser(userId);
  await admin.auth.admin.deleteUser(otherUserId);
});

describe('earlier separated movements (PUL-391 decision D)', () => {
  it('offers in November only the earlier months, newest first, with nothing checked nor on the budget side', async () => {
    if (!env) return;

    const months = await earlierMonths(ids.november);

    expect(months.map((m) => m.budgetId)).toEqual([ids.october, ids.september]);
    expect(await offered(ids.november)).toEqual([
      ['10/2026', [['Chantier Dupont', ['Peintre'], ['Carreleur']]]],
      ['9/2026', [['Ancien chantier', ['Bois'], ['Planches']]]],
    ]);
  });

  it('offers nothing before the first month', async () => {
    if (!env) return;

    expect(await earlierMonths(ids.september)).toEqual([]);
  });

  it.each([
    ['another user’s budget', () => ids.otherBudget],
    ['an unknown budget', () => crypto.randomUUID()],
  ])('answers 404 for %s', async (_, budgetId) => {
    if (!env) return;

    await expect(earlier.execute(budgetId(), authUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_NOT_FOUND',
    });
  });

  it('moves Chantier Dupont when Carreleur then Peintre are pointed, and stops offering them', async () => {
    if (!env) return;
    expect(await chantierValue()).toBe(20000);

    await toggleMovement.execute(ids.carreleur, authUser);
    expect(await chantierValue()).toBe(17000);
    expect(await offered(ids.november)).toEqual([
      ['10/2026', [['Chantier Dupont', ['Peintre'], []]]],
      ['9/2026', [['Ancien chantier', ['Bois'], ['Planches']]]],
    ]);

    await togglePrevision.execute(ids.peintre, authUser);
    expect(await chantierValue()).toBe(16000);
    expect(await offered(ids.november)).toEqual([
      ['9/2026', [['Ancien chantier', ['Bois'], ['Planches']]]],
    ]);
  });
});

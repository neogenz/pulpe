/**
 * « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393) and « Son argent
 * est sur » at creation (PUL-391) against local Supabase, on 12 November 2026:
 * November holds Salaire 5 000 checked and Prime 1 000 unchecked, so its
 * available is 6 000 and its checked balance 5 000; Compte courant (followed)
 * and Compte pro are entered at 5 000 after the salary. Amounts stay opaque
 * (`enc:N`). The cases run in order: each one starts from the state the
 * previous left.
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
import { type AssetCreate, BudgetFormulas } from 'pulpe-shared';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import { CacheService } from '@modules/cache/cache.service';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { FindBudgetWithDetailsUseCase } from '@modules/budget/application/find-budget-with-details.use-case';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { AssetMapper } from './infrastructure/mappers/asset.mapper';
import type { ExchangeRatePort } from './domain/ports/exchange-rate.port';
import type { AssetHistoryEntry } from './domain/asset.entity';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { GetAssetHistoryUseCase } from './application/get-asset-history.use-case';
import { CreateAssetUseCase } from './application/create-asset.use-case';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  ensureUserDEK: async () => Buffer.alloc(32),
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

const RULE = { code: 'ERR_BUSINESS_RULE_VIOLATION' };

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let client: SupabaseClient<Database>;
let userId: string;
let otherUserId: string;
let authUser: AuthenticatedUser;
let assets: SupabaseAssetRepository;
let budgets: SupabaseBudgetRepository;
let recalculation: RecalculateBudgetBalancesUseCase;
let netWorth: GetNetWorthUseCase;
let assetHistory: GetAssetHistoryUseCase;
let budgetDetails: FindBudgetWithDetailsUseCase;
let createAsset: CreateAssetUseCase;

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  november: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  pro: crypto.randomUUID(),
  livret: crypto.randomUUID(),
  carte: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  credit: crypto.randomUUID(),
  otherCategory: crypto.randomUUID(),
  otherAccount: crypto.randomUUID(),
};

const chantier = {
  categoryId: ids.category,
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: true,
} as const;

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function values() {
  const { assets: valued } = await netWorth.execute(authUser);
  return (id: string) => valued.find((asset) => asset.id === id)?.value;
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

async function linesVersées(assetId: string) {
  const { data, error } = await admin
    .from('budget_line')
    .select('*')
    .eq('asset_id', assetId);
  if (error) throw error;
  return data;
}

async function storedEndingBalance(): Promise<string | null> {
  const { data, error } = await admin
    .from('monthly_budget')
    .select('ending_balance')
    .eq('id', ids.november)
    .single();
  if (error) throw error;
  return data.ending_balance;
}

async function historyOf(id: string): Promise<AssetHistoryEntry[]> {
  return (await assetHistory.execute(id, { limit: 20 }, authUser)).entries;
}

/** The owner's accounts, lines and transfers: a refusal leaves them as they were. */
async function written(): Promise<number[]> {
  return Promise.all(
    (['asset', 'budget_line', 'asset_transfer'] as const).map(async (table) => {
      const { count, error } = await client
        .from(table)
        .select('id', { count: 'exact', head: true });
      if (error) throw error;
      return count ?? 0;
    }),
  );
}

async function createUser(prefix: string) {
  const email = `${prefix}-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  return { id: data.user.id, email };
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const owner = await createUser('funded-from-budget');
  userId = owner.id;
  otherUserId = (await createUser('funded-from-budget-other')).id;
  client = createClient<Database>(env.apiUrl, env.anonKey);
  const { error: signInError } = await client.auth.signInWithPassword({
    email: owner.email,
    password: PASSWORD,
  });
  if (signInError) throw new Error(`signIn: ${signInError.message}`);
  authUser = {
    id: userId,
    email: owner.email,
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
    admin.from('asset_category').insert([
      { id: ids.category, user_id: userId, name: 'Comptes' },
      { id: ids.otherCategory, user_id: otherUserId, name: 'Comptes' },
    ]),
  );
  await ok(
    admin.from('asset').insert([
      { ...base, id: ids.courant, name: 'Compte courant', in_pulpe: true },
      { ...base, id: ids.pro, name: 'Compte pro' },
      { ...base, id: ids.livret, name: 'Livret EUR', currency: 'EUR' },
      { ...base, id: ids.carte, name: 'Carte', direction: 'owe' },
      {
        ...base,
        id: ids.ancien,
        name: 'Ancien compte',
        archived_at: '2026-09-01T00:00:00Z',
      },
      {
        ...base,
        id: ids.commun,
        name: 'Compte commun',
        separated_from_budget: true,
      },
      {
        ...base,
        id: ids.credit,
        name: 'Crédit chantier',
        direction: 'owe',
        separated_from_budget: true,
      },
      {
        ...base,
        id: ids.otherAccount,
        user_id: otherUserId,
        category_id: ids.otherCategory,
        name: 'Compte',
      },
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      (
        [
          [ids.courant, 5000],
          [ids.pro, 5000],
          [ids.livret, 1000],
          [ids.carte, 300],
          [ids.ancien, 0],
          [ids.commun, 3000],
          [ids.credit, 8000],
        ] as const
      ).map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId,
        value: `enc:${value}`,
        recorded_at: '2026-11-01T08:00:00Z',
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
  const income = {
    budget_id: ids.november,
    kind: 'income',
    recurrence: 'one_off',
    is_manually_adjusted: false,
  } as const;
  await ok(
    admin.from('budget_line').insert([
      {
        ...income,
        id: crypto.randomUUID(),
        name: 'Salaire',
        amount: 'enc:5000',
        checked_at: '2026-11-01T07:00:00Z',
      },
      {
        ...income,
        id: crypto.randomUUID(),
        name: 'Prime',
        amount: 'enc:1000',
      },
    ]),
  );

  assets = new SupabaseAssetRepository(provider, encryption, logger);
  budgets = new SupabaseBudgetRepository(provider, encryption);
  recalculation = new RecalculateBudgetBalancesUseCase(budgets, logger);
  const settings = {
    findSettings: async () => ({ currency: 'CHF' }),
  } as unknown as UserRepositoryPort;
  const rates = { getRate: async () => 1 } as unknown as ExchangeRatePort;
  const store = new Map<string, unknown>();
  const cache = new CacheService(
    {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: unknown) => void store.set(key, value),
      del: async (key: string) => void store.delete(key),
    } as never,
    logger,
  );
  netWorth = new GetNetWorthUseCase(assets, settings, rates, logger);
  assetHistory = new GetAssetHistoryUseCase(assets, settings, rates, logger);
  budgetDetails = new FindBudgetWithDetailsUseCase(budgets, cache, logger);
  createAsset = new CreateAssetUseCase(
    assets,
    settings,
    recalculation,
    cache,
    logger,
  );

  await recalculation.recalculate(ids.november);
  setSystemTime(new Date('2026-11-12T10:00:00+01:00'));
});

afterAll(async () => {
  setSystemTime();
  if (env) {
    await admin.auth.admin.deleteUser(userId);
    await admin.auth.admin.deleteUser(otherUserId);
  }
});

describe('a separated account at creation (PUL-391, PUL-393)', () => {
  let martinId: string;
  let versée: { id: string };

  it('starts as the ticket says: 5 000 on each account, 6 000 available, 5 000 checked', async () => {
    if (!env) return;

    const of = await values();

    expect([of(ids.courant), of(ids.pro)]).toEqual([5000, 5000]);
    expect(await november()).toEqual({ available: 6000, checked: 5000 });
    expect(await storedEndingBalance()).toBe('enc:6000');
  });

  it('creates Chantier Dupont unfunded with its money on Compte pro: the budget is untouched', async () => {
    if (!env) return;

    const dupont = await createAsset.execute(
      {
        ...chantier,
        name: 'Chantier Dupont',
        value: 20000,
        holdingAccountId: ids.pro,
      },
      authUser,
    );

    const of = await values();
    const listed = new AssetMapper()
      .toNetWorthApi(await netWorth.execute(authUser))
      .assets.find((asset) => asset.id === dupont.id);
    expect(new AssetMapper().toApi(dupont).holdingAccountId).toBe(ids.pro);
    expect(listed?.holdingAccountId).toBe(ids.pro);
    expect([of(dupont.id), of(ids.pro)]).toEqual([20000, 5000]);
    expect((await november()).available).toBe(6000);
  });

  it('answers « Oui » for Chantier Martin: a checked Dépense in November, no creation line, the month refreshed', async () => {
    if (!env) return;
    const [, , transfersBefore] = await written();
    const cachedLines = (await budgetDetails.execute(ids.november, authUser))
      .budgetLines.length;

    const martin = await createAsset.execute(
      {
        ...chantier,
        name: 'Chantier Martin',
        value: 3000,
        fundedFromAssetId: ids.courant,
        fundedFromBudget: true,
        holdingAccountId: ids.courant,
      },
      authUser,
    );
    martinId = martin.id;

    const lines = await linesVersées(martinId);
    [versée] = lines;
    const of = await values();
    const details = await budgetDetails.execute(ids.november, authUser);
    expect(lines).toEqual([
      expect.objectContaining({
        budget_id: ids.november,
        name: 'Chantier Martin',
        kind: 'expense',
        recurrence: 'one_off',
        amount: 'enc:3000',
        account_id: ids.courant,
        asset_id: martinId,
        checked_at: expect.any(String),
      }),
    ]);
    expect((await written())[2]).toBe(transfersBefore);
    expect([of(ids.courant), of(martinId)]).toEqual([2000, 3000]);
    expect(await november()).toEqual({ available: 3000, checked: 2000 });
    expect(await storedEndingBalance()).toBe('enc:3000');
    expect(martin.holdingAccountId).toBe(ids.courant);
    expect(details.budgetLines).toHaveLength(cachedLines + 1);
    expect(details.budgetLines.map((line) => line.id)).toContain(versée.id);
  });

  it('shows the starting entry at 0 then the Dépense +3 000 in its history', async () => {
    if (!env) return;

    expect(await historyOf(martinId)).toEqual([
      expect.objectContaining({
        type: 'movement',
        id: versée.id,
        name: 'Chantier Martin',
        effect: 3000,
      }),
      expect.objectContaining({ type: 'snapshot', value: 0 }),
    ]);
  });

  it('follows the Dépense: 3 500 moves both accounts, deleting it puts them back', async () => {
    if (!env) return;

    await ok(
      admin
        .from('budget_line')
        .update({ amount: 'enc:3500' })
        .eq('id', versée.id),
    );
    const raised = await values();
    const raisedMonth = await november();
    await ok(admin.from('budget_line').delete().eq('id', versée.id));
    const removed = await values();

    expect([raised(ids.courant), raised(martinId)]).toEqual([1500, 3500]);
    expect(raisedMonth.available).toBe(2500);
    expect([removed(ids.courant), removed(martinId)]).toEqual([5000, 0]);
    expect((await november()).available).toBe(6000);
  });

  it('answers « Non »: the creation line of PUL-393 CA11, the budget untouched', async () => {
    if (!env) return;

    const martin = await createAsset.execute(
      {
        ...chantier,
        name: 'Chantier Martin',
        value: 3000,
        fundedFromAssetId: ids.courant,
        fundedFromBudget: false,
        holdingAccountId: ids.courant,
      },
      authUser,
    );

    const of = await values();
    const [creation] = await historyOf(martin.id);
    expect(creation).toMatchObject({
      type: 'movement',
      name: 'Création de Chantier Martin',
      effect: 3000,
    });
    expect(await linesVersées(martin.id)).toEqual([]);
    expect([of(ids.courant), of(martin.id)]).toEqual([2000, 3000]);
    expect((await november()).available).toBe(6000);
    expect(martin.holdingAccountId).toBe(ids.courant);
  });

  it('takes the holding account from its own field, never from the source', async () => {
    if (!env) return;
    const funded = {
      ...chantier,
      value: 100,
      fundedFromAssetId: ids.courant,
      fundedFromBudget: true,
    };

    const onPro = await createAsset.execute(
      { ...funded, name: 'Chantier Pro', holdingAccountId: ids.pro },
      authUser,
    );
    const unlinked = await createAsset.execute(
      { ...funded, name: 'Chantier Libre' },
      authUser,
    );

    expect(onPro.holdingAccountId).toBe(ids.pro);
    expect(unlinked.holdingAccountId).toBeNull();
  });

  it.each([
    [
      'a funded CHF account without an answer',
      { fundedFromAssetId: ids.courant },
    ],
    ['an answer without a source account', { fundedFromBudget: true }],
    [
      'an answer for an account in another currency',
      {
        currency: 'EUR',
        fundedFromAssetId: ids.livret,
        fundedFromBudget: true,
      },
    ],
    [
      'a holding account on an account of the budget',
      { separatedFromBudget: false, holdingAccountId: ids.pro },
    ],
    [
      'a holding account on a separated debt',
      { direction: 'owe', holdingAccountId: ids.pro },
    ],
    ['a debt as holder', { holdingAccountId: ids.carte }],
    ['a separated holder', { holdingAccountId: ids.commun }],
    ['a holder in another currency', { holdingAccountId: ids.livret }],
    ['an archived holder', { holdingAccountId: ids.ancien }],
    [
      "another user's account as holder",
      { holdingAccountId: ids.otherAccount },
    ],
  ] as [string, Partial<AssetCreate>][])(
    'refuses %s and writes nothing',
    async (_, fields) => {
      if (!env) return;
      const before = await written();

      await expect(
        createAsset.execute(
          { ...chantier, name: 'Chantier Refusé', value: 1000, ...fields },
          authUser,
        ),
      ).rejects.toMatchObject(RULE);
      expect(await written()).toEqual(before);
    },
  );

  it('refuses « Oui » in a month without a budget and writes nothing', async () => {
    if (!env) return;
    const before = await written();
    setSystemTime(new Date('2026-10-12T10:00:00+02:00'));

    const refused = await createAsset
      .execute(
        {
          ...chantier,
          name: 'Chantier Octobre',
          value: 1000,
          fundedFromAssetId: ids.courant,
          fundedFromBudget: true,
        },
        authUser,
      )
      .catch((error: unknown) => error);
    setSystemTime(new Date('2026-11-12T10:00:00+01:00'));

    expect(refused).toMatchObject({ code: 'ERR_ASSET_FUNDING_NEEDS_BUDGET' });
    expect(await written()).toEqual(before);
  });
});

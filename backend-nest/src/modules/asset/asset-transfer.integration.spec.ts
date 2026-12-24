/**
 * PUL-393 (epic PUL-388) transfers between accounts, against local Supabase,
 * on the ticket's data set: « Compte courant » 5 000 (entry of 1 November),
 * « Revolut » 200 (entry of 11 November), « Chantier Dupont » 20 000 separated
 * (1 November), and Salaire 6 000 in November, so its available is 6 000.
 * Amounts stay opaque (`enc:N`). The cases run in order: each one starts from
 * the state the previous left.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BudgetFormulas } from 'pulpe-shared';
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
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import type { ExchangeRatePort } from './domain/ports/exchange-rate.port';
import type { AssetHistoryEntry } from './domain/asset.entity';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { GetAssetHistoryUseCase } from './application/get-asset-history.use-case';
import { CreateAssetUseCase } from './application/create-asset.use-case';
import { RemoveAssetUseCase } from './application/remove-asset.use-case';
import { CreateAssetTransferUseCase } from './application/create-asset-transfer.use-case';
import { UpdateAssetTransferUseCase } from './application/update-asset-transfer.use-case';
import { RemoveAssetTransferUseCase } from './application/remove-asset-transfer.use-case';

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

const START_OF_10_NOVEMBER = '2026-11-09T23:00:00Z';
const START_OF_11_NOVEMBER = '2026-11-10T23:00:00Z';
const REVOLUT_ENTRY = '2026-11-11T08:00:00Z';
const RULE = { code: 'ERR_BUSINESS_RULE_VIOLATION' };
const NOT_FOUND = { code: 'ERR_ASSET_NOT_FOUND' };

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let client: SupabaseClient<Database>;
let userId: string;
let authUser: AuthenticatedUser;
let assets: SupabaseAssetRepository;
let budgets: SupabaseBudgetRepository;
let recalculation: RecalculateBudgetBalancesUseCase;
let netWorth: GetNetWorthUseCase;
let assetHistory: GetAssetHistoryUseCase;
let createAsset: CreateAssetUseCase;
let removeAsset: RemoveAssetUseCase;
let createTransfer: CreateAssetTransferUseCase;
let updateTransfer: UpdateAssetTransferUseCase;
let removeTransfer: RemoveAssetTransferUseCase;

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  november: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  revolut: crypto.randomUUID(),
  dupont: crypto.randomUUID(),
  lyon: crypto.randomUUID(),
  credit: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
};

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function values() {
  const { assets: valued, totals } = await netWorth.execute(authUser);
  const of = (id: string) => valued.find((asset) => asset.id === id)?.value;
  return { of, totals };
}

/** « Disponible à dépenser » of November, as an installed app sums it. */
async function available(): Promise<number> {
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
  return BudgetFormulas.calculateAllMetrics(budgetLines, transactions, rollover)
    .remaining;
}

/** The November rows and stored total: a transfer must touch none of them. */
async function budgetRows(): Promise<unknown[]> {
  const read = async (table: 'budget_line' | 'transaction') => {
    const { data, error } = await admin
      .from(table)
      .select('*')
      .eq('budget_id', ids.november)
      .order('id');
    if (error) throw error;
    return data;
  };
  const { data, error } = await admin
    .from('monthly_budget')
    .select('ending_balance')
    .eq('id', ids.november)
    .single();
  if (error) throw error;
  return [await read('budget_line'), await read('transaction'), data];
}

async function historyOf(id: string): Promise<AssetHistoryEntry[]> {
  return (await assetHistory.execute(id, { limit: 20 }, authUser)).entries;
}

async function transferEntries(id: string) {
  return (await historyOf(id)).flatMap((entry) =>
    entry.type === 'movement' && entry.transfer ? [entry] : [],
  );
}

async function transferCount(): Promise<number> {
  const { count, error } = await admin
    .from('asset_transfer')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (error) throw error;
  return count ?? 0;
}

async function assetCount(): Promise<number> {
  const { count, error } = await admin
    .from('asset')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (error) throw error;
  return count ?? 0;
}

const iso = (instant: string) => new Date(instant).toISOString();

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `asset-transfer-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  userId = data.user.id;
  client = createClient<Database>(env.apiUrl, env.anonKey);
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
      { ...base, id: ids.revolut, name: 'Revolut' },
      {
        ...base,
        id: ids.dupont,
        name: 'Chantier Dupont',
        separated_from_budget: true,
      },
      {
        ...base,
        id: ids.lyon,
        name: 'Chantier Lyon',
        currency: 'EUR',
        separated_from_budget: true,
      },
      { ...base, id: ids.credit, name: 'Crédit auto', direction: 'owe' },
      {
        ...base,
        id: ids.ancien,
        name: 'Ancien',
        archived_at: '2026-09-01T00:00:00Z',
      },
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      (
        [
          [ids.courant, 5000, '2026-11-01T08:00:00Z'],
          [ids.revolut, 200, REVOLUT_ENTRY],
          [ids.dupont, 20000, '2026-11-01T08:00:00Z'],
          [ids.lyon, 1000, '2026-11-05T08:00:00Z'],
          [ids.credit, 12000, '2026-11-01T08:00:00Z'],
          [ids.ancien, 300, '2026-08-01T08:00:00Z'],
        ] as const
      ).map(([assetId, value, recordedAt]) => ({
        user_id: userId,
        asset_id: assetId,
        value: `enc:${value}`,
        recorded_at: recordedAt,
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
  await ok(
    admin.from('budget_line').insert({
      id: ids.salaire,
      budget_id: ids.november,
      name: 'Salaire',
      amount: 'enc:6000',
      kind: 'income',
      recurrence: 'one_off',
      is_manually_adjusted: false,
      account_id: ids.courant,
    }),
  );

  assets = new SupabaseAssetRepository(provider, encryption, logger);
  budgets = new SupabaseBudgetRepository(provider, encryption);
  recalculation = new RecalculateBudgetBalancesUseCase(budgets, logger);
  const settings = {
    findSettings: async () => ({ currency: 'CHF' }),
  } as unknown as UserRepositoryPort;
  const rates = { getRate: async () => 0.94 } as unknown as ExchangeRatePort;
  const cache = {
    invalidateForUser: async () => {},
  } as unknown as CacheService;
  netWorth = new GetNetWorthUseCase(assets, settings, rates, logger);
  assetHistory = new GetAssetHistoryUseCase(assets, settings, rates, logger);
  createAsset = new CreateAssetUseCase(
    assets,
    settings,
    recalculation,
    cache,
    logger,
  );
  removeAsset = new RemoveAssetUseCase(assets, cache, recalculation, logger);
  createTransfer = new CreateAssetTransferUseCase(assets, logger);
  updateTransfer = new UpdateAssetTransferUseCase(assets, logger);
  removeTransfer = new RemoveAssetTransferUseCase(assets, logger);

  await recalculation.recalculate(ids.november);
});

afterAll(async () => {
  if (env) await admin.auth.admin.deleteUser(userId);
});

describe('transfers between accounts (PUL-393)', () => {
  let ca2Id: string;

  it('starts as the ticket says: 5 000, 200, 20 000 and 6 000 available', async () => {
    if (!env) return;

    const { of } = await values();

    expect([of(ids.courant), of(ids.revolut), of(ids.dupont)]).toEqual([
      5000, 200, 20000,
    ]);
    expect(await available()).toBe(6000);
  });

  it('moves 600 from Compte courant to Revolut and touches no budget figure (CA2)', async () => {
    if (!env) return;
    const before = await values();
    const rowsBefore = await budgetRows();

    const transfer = await createTransfer.execute(
      { fromAssetId: ids.courant, toAssetId: ids.revolut, amount: 600 },
      authUser,
    );
    ca2Id = transfer.id;

    const after = await values();
    expect(transfer).toMatchObject({ amount: 600, isCreation: false });
    expect([after.of(ids.courant), after.of(ids.revolut)]).toEqual([4400, 800]);
    expect(after.totals).toEqual(before.totals);
    expect(await available()).toBe(6000);
    expect(await budgetRows()).toEqual(rowsBefore);
  });

  it('lists the transfer once on each account, named after the other one (CA3)', async () => {
    if (!env) return;

    const [out] = await transferEntries(ids.courant);
    const [incoming] = await transferEntries(ids.revolut);

    expect(out).toMatchObject({
      id: ca2Id,
      name: 'Virement vers Revolut',
      effect: -600,
      supersededAt: null,
      transfer: {
        label: { kind: 'to', name: 'Revolut', nameStartsWithVowel: false },
      },
    });
    expect(incoming).toMatchObject({
      id: ca2Id,
      name: 'Virement de Compte courant',
      effect: 600,
      supersededAt: null,
      transfer: {
        label: {
          kind: 'from',
          name: 'Compte courant',
          nameStartsWithVowel: false,
        },
      },
    });
  });

  it('refuses a pair the lists do not offer, and a future date, writing nothing (CA4, CA7, CA10)', async () => {
    if (!env) return;
    const count = await transferCount();
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    const refused = [
      { fromAssetId: ids.courant, toAssetId: ids.dupont },
      { fromAssetId: ids.dupont, toAssetId: ids.lyon },
      { fromAssetId: ids.courant, toAssetId: ids.credit },
      { fromAssetId: ids.ancien, toAssetId: ids.courant },
      { fromAssetId: ids.courant, toAssetId: ids.courant },
      {
        fromAssetId: ids.courant,
        toAssetId: ids.revolut,
        transferredAt: tomorrow,
      },
    ];

    for (const pair of refused) {
      await expect(
        createTransfer.execute({ ...pair, amount: 100 }, authUser),
      ).rejects.toMatchObject(RULE);
    }
    await expect(
      updateTransfer.execute(ca2Id, { toAssetId: ids.dupont }, authUser),
    ).rejects.toMatchObject(RULE);
    await expect(
      updateTransfer.execute(ca2Id, { fromAssetId: ids.dupont }, authUser),
    ).rejects.toMatchObject(RULE);
    expect(await transferCount()).toBe(count);
  });

  it('follows an edit of the amount, then of the accounts and the date (CA8, CA10)', async () => {
    if (!env) return;

    await updateTransfer.execute(ca2Id, { amount: 700 }, authUser);
    const amount = await values();
    await updateTransfer.execute(
      ca2Id,
      { fromAssetId: ids.revolut, toAssetId: ids.courant },
      authUser,
    );
    const swapped = await values();
    const [onCourant] = await transferEntries(ids.courant);
    await updateTransfer.execute(
      ca2Id,
      { transferredAt: START_OF_11_NOVEMBER },
      authUser,
    );
    const dated = await values();

    expect([amount.of(ids.courant), amount.of(ids.revolut)]).toEqual([
      4300, 900,
    ]);
    expect([swapped.of(ids.courant), swapped.of(ids.revolut)]).toEqual([
      5700, -500,
    ]);
    expect(onCourant).toMatchObject({
      name: 'Virement de Revolut',
      effect: 700,
    });
    // Revolut's entry of 11 November already holds it: only Compte courant moves.
    expect([dated.of(ids.courant), dated.of(ids.revolut)]).toEqual([5700, 200]);
  });

  it('removes the transfer from both accounts and both histories (CA9)', async () => {
    if (!env) return;

    await removeTransfer.execute(ca2Id, authUser);

    const { of } = await values();
    expect([of(ids.courant), of(ids.revolut)]).toEqual([5000, 200]);
    expect(await transferEntries(ids.courant)).toEqual([]);
    expect(await transferEntries(ids.revolut)).toEqual([]);
  });

  it('answers 404 for an unknown transfer', async () => {
    if (!env) return;
    const unknown = crypto.randomUUID();

    await expect(
      updateTransfer.execute(unknown, { amount: 1 }, authUser),
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      removeTransfer.execute(unknown, authUser),
    ).rejects.toMatchObject(NOT_FOUND);
  });

  it('counts a transfer dated before Revolut entry only on Compte courant, greyed under that entry (CA10)', async () => {
    if (!env) return;

    const transfer = await createTransfer.execute(
      {
        fromAssetId: ids.courant,
        toAssetId: ids.revolut,
        amount: 600,
        transferredAt: START_OF_10_NOVEMBER,
      },
      authUser,
    );
    const tenth = await values();
    const revolutHistory = await historyOf(ids.revolut);
    await updateTransfer.execute(
      transfer.id,
      { transferredAt: START_OF_11_NOVEMBER },
      authUser,
    );
    const eleventh = await values();
    await removeTransfer.execute(transfer.id, authUser);

    expect([tenth.of(ids.courant), tenth.of(ids.revolut)]).toEqual([4400, 200]);
    expect(revolutHistory.map((entry) => [entry.type, entry.id])).toEqual([
      ['snapshot', expect.any(String)],
      ['movement', transfer.id],
    ]);
    expect(revolutHistory[1]).toMatchObject({
      effect: 600,
      supersededAt: iso(REVOLUT_ENTRY),
    });
    expect([eleventh.of(ids.courant), eleventh.of(ids.revolut)]).toEqual([
      4400, 200,
    ]);
  });

  it('greys a transfer once Revolut has a newer entry (CA10)', async () => {
    if (!env) return;
    const transfer = await createTransfer.execute(
      {
        fromAssetId: ids.courant,
        toAssetId: ids.revolut,
        amount: 600,
        transferredAt: '2026-11-11T09:00:00Z',
      },
      authUser,
    );

    await ok(
      admin.from('asset_snapshot').insert({
        user_id: userId,
        asset_id: ids.revolut,
        value: 'enc:800',
        recorded_at: '2026-11-11T10:00:00Z',
      }),
    );

    const [onRevolut] = await transferEntries(ids.revolut);
    const [onCourant] = await transferEntries(ids.courant);
    const { of } = await values();
    expect(onRevolut.supersededAt).toBe(iso('2026-11-11T10:00:00Z'));
    expect(onCourant.supersededAt).toBeNull();
    expect([of(ids.courant), of(ids.revolut)]).toEqual([4400, 800]);
    await removeTransfer.execute(transfer.id, authUser);
  });

  it('creates a separated account without funding: its entry, net worth up 3 000 (CA12), then moves 2 000 between separated accounts (CA6)', async () => {
    if (!env) return;
    const before = await values();

    const martin = await createAsset.execute(
      {
        name: 'Chantier Martin',
        categoryId: ids.category,
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        value: 3000,
        separatedFromBudget: true,
      },
      authUser,
    );
    const created = await values();
    const martinHistory = await historyOf(martin.id);
    await createTransfer.execute(
      { fromAssetId: ids.dupont, toAssetId: martin.id, amount: 2000 },
      authUser,
    );
    const moved = await values();
    await removeAsset.execute(martin.id, authUser);
    const [onDupont] = await transferEntries(ids.dupont);

    expect([created.of(ids.courant), created.of(martin.id)]).toEqual([
      5000, 3000,
    ]);
    expect(created.totals.net).toBe(before.totals.net + 3000);
    expect(martinHistory).toEqual([
      expect.objectContaining({ type: 'snapshot', value: 3000 }),
    ]);
    expect([moved.of(ids.dupont), moved.of(martin.id)]).toEqual([18000, 5000]);
    expect(await available()).toBe(6000);
    // Deleting Chantier Martin keeps the transfer on Chantier Dupont.
    expect((await values()).of(ids.dupont)).toBe(18000);
    expect(onDupont).toMatchObject({
      name: 'Virement vers un compte supprimé',
      effect: -2000,
      transfer: { label: { kind: 'to', name: null } },
    });
  });

  it('refuses a funding the creation list does not offer, creating nothing (CA13)', async () => {
    if (!env) return;
    const count = await assetCount();
    const martin = {
      name: 'Chantier Martin',
      categoryId: ids.category,
      currency: 'CHF' as const,
      direction: 'own' as const,
      inPulpe: false,
      value: 3000,
      separatedFromBudget: true,
      fundedFromAssetId: ids.courant,
      fundedFromBudget: false,
    };
    const refused = [
      { ...martin, direction: 'owe' as const },
      { ...martin, value: 0 },
      { ...martin, separatedFromBudget: false },
      { ...martin, fundedFromAssetId: ids.dupont },
      { ...martin, currency: 'EUR' as const },
    ];

    for (const dto of refused) {
      await expect(createAsset.execute(dto, authUser)).rejects.toMatchObject(
        RULE,
      );
    }
    expect(await assetCount()).toBe(count);
  });

  describe('a separated account funded from Compte courant (CA11, CA14, CA15)', () => {
    let martinId: string;
    let creationId: string;

    it('opens Chantier Martin with 3 000 taken from Compte courant, one history line each (CA11)', async () => {
      if (!env) return;
      const before = await values();

      const martin = await createAsset.execute(
        {
          name: 'Chantier Martin',
          categoryId: ids.category,
          currency: 'CHF',
          direction: 'own',
          inPulpe: false,
          value: 3000,
          separatedFromBudget: true,
          fundedFromAssetId: ids.courant,
          fundedFromBudget: false,
        },
        authUser,
      );
      martinId = martin.id;

      const after = await values();
      const martinHistory = await historyOf(martinId);
      const [onCourant] = await transferEntries(ids.courant);
      creationId = onCourant.id;
      expect([after.of(ids.courant), after.of(martinId)]).toEqual([2000, 3000]);
      expect(after.totals).toEqual(before.totals);
      expect(martinHistory).toEqual([
        expect.objectContaining({
          type: 'movement',
          id: creationId,
          name: 'Création de Chantier Martin',
          effect: 3000,
        }),
      ]);
      expect(onCourant).toMatchObject({
        name: 'Création de Chantier Martin',
        effect: -3000,
        transfer: {
          isCreation: true,
          label: { kind: 'creation', name: 'Chantier Martin' },
        },
      });
      expect(await available()).toBe(6000);
    });

    it('changes only the amount of the creation line (CA14)', async () => {
      if (!env) return;

      for (const patch of [
        { toAssetId: ids.revolut },
        { fromAssetId: ids.revolut },
        { transferredAt: null },
      ]) {
        await expect(
          updateTransfer.execute(creationId, patch, authUser),
        ).rejects.toMatchObject(RULE);
      }
      await updateTransfer.execute(creationId, { amount: 3500 }, authUser);

      const { of } = await values();
      expect([of(ids.courant), of(martinId)]).toEqual([1500, 3500]);
    });

    it('gives the money back and shows the starting entry again once the line is deleted (CA15)', async () => {
      if (!env) return;

      await removeTransfer.execute(creationId, authUser);

      const { of } = await values();
      expect([of(ids.courant), of(martinId)]).toEqual([5000, 0]);
      expect(await historyOf(martinId)).toEqual([
        expect.objectContaining({ type: 'snapshot', value: 0 }),
      ]);
      expect(await transferEntries(ids.courant)).toEqual([]);
    });
  });

  it('keeps a transfer on Compte courant once Revolut is deleted, then drops it with Compte courant', async () => {
    if (!env) return;
    const transfer = await createTransfer.execute(
      { fromAssetId: ids.courant, toAssetId: ids.revolut, amount: 600 },
      authUser,
    );

    await removeAsset.execute(ids.revolut, authUser);
    const [kept] = await transferEntries(ids.courant);
    const courant = (await values()).of(ids.courant);
    await removeAsset.execute(ids.courant, authUser);

    expect(courant).toBe(4400);
    expect(kept).toMatchObject({
      id: transfer.id,
      name: 'Virement vers un compte supprimé',
      transfer: { label: { kind: 'to', name: null } },
    });
    const { data } = await admin
      .from('asset_transfer')
      .select('id')
      .eq('id', transfer.id);
    expect(data).toEqual([]);
  });

  it('still creates an account through the six arguments installed apps send', async () => {
    if (!env) return;

    const { error } = await client.rpc('create_asset_with_first_snapshot', {
      p_category_id: ids.category,
      p_name: 'Livret',
      p_currency: 'CHF',
      p_direction: 'own',
      p_in_pulpe: false,
      p_value: 'enc:1500',
    });

    expect(error).toBeNull();
    const { data: livret } = await admin
      .from('asset')
      .select('id')
      .eq('user_id', userId)
      .eq('name', 'Livret')
      .single()
      .throwOnError();
    const { of } = await values();
    expect(of(livret.id)).toBe(1500);
  });
});

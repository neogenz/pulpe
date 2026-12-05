/**
 * « Son argent est sur » (PUL-391, decision A) against local Supabase: Chantier
 * Dupont (separated, 20 000) names the budget account its money is on. The
 * update accepts only what the shared `holdingAccount` list offers, and
 * `GET /v1/assets` returns the link. Amounts stay opaque (`enc:N`). The cases
 * run in order: each one starts from the state the previous left.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Buffer } from 'node:buffer';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ensureSupabaseAvailable,
  IS_DEDICATED_INTEGRATION_RUN,
  type SupabaseEnv,
} from '@/test/local-supabase';
import type { Database } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import type { CacheService } from '@modules/cache/cache.service';
import type { PrecomputedBudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { AssetMapper } from './infrastructure/mappers/asset.mapper';
import type { ExchangeRatePort } from './domain/ports/exchange-rate.port';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  encryptAmount: (amount: number) => `enc:${amount}`,
  decryptAmount: (ciphertext: string) => Number(ciphertext.slice(4)),
} as unknown as EncryptionPort;
const logger = {
  info: () => {},
  debug: () => {},
  warn: () => {},
  trace: () => {},
} as unknown as InfoLogger;

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let userId: string;
let authUser: AuthenticatedUser;
let update: UpdateAssetUseCase;
let netWorth: GetNetWorthUseCase;

const ids = {
  category: crypto.randomUUID(),
  pro: crypto.randomUUID(),
  revolut: crypto.randomUUID(),
  livret: crypto.randomUUID(),
  carte: crypto.randomUUID(),
  ancien: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  credit: crypto.randomUUID(),
};

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

async function storedLink(id: string): Promise<string | null> {
  const { data, error } = await admin
    .from('asset')
    .select('holding_account_id')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data.holding_account_id;
}

/** `GET /v1/assets` as the controller maps it. */
async function listedLinks(): Promise<Record<string, string | null>> {
  const api = new AssetMapper().toNetWorthApi(await netWorth.execute(authUser));
  return Object.fromEntries(
    api.assets.map((asset) => [asset.name, asset.holdingAccountId ?? null]),
  );
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `holding-account-${crypto.randomUUID()}@test.local`;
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
      { ...base, id: ids.pro, name: 'Compte pro' },
      { ...base, id: ids.revolut, name: 'Revolut' },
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
        id: ids.chantier,
        name: 'Chantier Dupont',
        separated_from_budget: true,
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
    ]),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      [
        [ids.pro, 5000],
        [ids.revolut, 200],
        [ids.livret, 1000],
        [ids.carte, 300],
        [ids.ancien, 0],
        [ids.chantier, 20000],
        [ids.commun, 3000],
        [ids.credit, 8000],
      ].map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId as string,
        value: `enc:${value}`,
        recorded_at: '2026-10-01T08:00:00Z',
      })),
    ),
  );

  const assets = new SupabaseAssetRepository(provider, encryption, logger);
  update = new UpdateAssetUseCase(
    assets,
    { invalidateForUser: async () => {} } as unknown as CacheService,
    {} as PrecomputedBudgetRecalculationPort,
    logger,
  );
  netWorth = new GetNetWorthUseCase(
    assets,
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    { getRate: async () => 1 } as unknown as ExchangeRatePort,
    logger,
  );
});

afterAll(async () => {
  if (env) await admin.auth.admin.deleteUser(userId);
});

describe('« Son argent est sur » (PUL-391)', () => {
  it('links Chantier Dupont to Compte pro, lists it, then clears it', async () => {
    if (!env) return;

    const linked = await update.execute(
      ids.chantier,
      { holdingAccountId: ids.pro },
      authUser,
    );

    expect(new AssetMapper().toApi(linked).holdingAccountId).toBe(ids.pro);
    expect(await listedLinks()).toMatchObject({
      'Chantier Dupont': ids.pro,
      'Compte pro': null,
      'Compte commun': null,
    });

    const cleared = await update.execute(
      ids.chantier,
      { holdingAccountId: null },
      authUser,
    );

    expect(cleared.holdingAccountId).toBeNull();
    expect((await listedLinks())['Chantier Dupont']).toBeNull();
  });

  it.each([
    ['a separated holder', 'chantier', 'commun'],
    ['a debt', 'chantier', 'carte'],
    ['another currency', 'chantier', 'livret'],
    ['an archived account not stored', 'chantier', 'ancien'],
    ['the account itself', 'chantier', 'chantier'],
    ['a link on a budget account', 'pro', 'revolut'],
    ['a link on a separated debt', 'credit', 'pro'],
  ] as const)('refuses %s and writes nothing', async (_, account, holder) => {
    if (!env) return;

    await expect(
      update.execute(ids[account], { holdingAccountId: ids[holder] }, authUser),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(await storedLink(ids[account])).toBeNull();
  });

  it('keeps the link on a rename once the holder is archived', async () => {
    if (!env) return;
    await update.execute(ids.chantier, { holdingAccountId: ids.pro }, authUser);
    await update.execute(ids.pro, { archived: true }, authUser);

    const renamed = await update.execute(
      ids.chantier,
      { name: 'Chantier Dupont SA' },
      authUser,
    );
    const resent = await update.execute(
      ids.chantier,
      { name: 'Chantier Dupont', holdingAccountId: ids.pro },
      authUser,
    );

    expect(renamed.holdingAccountId).toBe(ids.pro);
    expect(resent.holdingAccountId).toBe(ids.pro);
  });
});

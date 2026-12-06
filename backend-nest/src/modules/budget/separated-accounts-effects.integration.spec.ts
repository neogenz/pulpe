/**
 * PUL-389 (epic PUL-388) effects of a separated account's movements, on the
 * ticket's data set, in the current budget month: « Chantier Dupont » 20 000
 * with an unchecked « Carreleur » 3 000 (CA10), and « Compte commun » 4 000
 * with a checked savings line of 500 linked to « Voyage » (CA31).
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
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import type { ExchangeRatePort } from '@modules/asset/domain/ports/exchange-rate.port';
import { GetAssetHistoryUseCase } from '@modules/asset/application/get-asset-history.use-case';
import { SupabaseSavingsGoalRepository } from '@modules/savings-goal/infrastructure/persistence/supabase-savings-goal.repository';
import { GetSavingsGoalProgressUseCase } from '@modules/savings-goal/application/get-savings-goal-progress.use-case';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';

const PASSWORD = 'test-password-123';
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  decryptAmount: (ciphertext: string) => Number(ciphertext.slice(4)),
  tryDecryptAmount: (ciphertext: string | null) =>
    ciphertext ? Number(ciphertext.slice(4)) : 0,
} as unknown as EncryptionPort;
const logger = {
  info: () => {},
  debug: () => {},
  warn: () => {},
  trace: () => {},
} as unknown as InfoLogger;

// No pay day: the budget period is the calendar month, today's in the server.
const today = new Date();
const month = today.getMonth() + 1;
const year = today.getFullYear();
const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  budget: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  carreleur: crypto.randomUUID(),
  epargne: crypto.randomUUID(),
  voyage: crypto.randomUUID(),
};

let env: SupabaseEnv | null = null;
let admin: SupabaseClient<Database>;
let userId: string;
let provider: AuthenticatedSupabaseProvider;
let authUser: AuthenticatedUser;

async function ok(result: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await result;
  if (error) throw error;
}

beforeAll(async () => {
  const resolved = await ensureSupabaseAvailable().catch((error) => {
    if (IS_DEDICATED_INTEGRATION_RUN) throw error;
    return null;
  });
  if (!resolved) return;
  env = resolved;
  admin = createClient<Database>(env.apiUrl, env.serviceRoleKey);
  const email = `separated-effects-${crypto.randomUUID()}@test.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  userId = data.user.id;
  const client = createClient<Database>(env.apiUrl, env.anonKey);
  await client.auth.signInWithPassword({ email, password: PASSWORD });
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

  const base = { user_id: userId, category_id: ids.category, currency: 'CHF' };
  await ok(
    admin
      .from('asset_category')
      .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
  );
  await ok(
    admin.from('asset').insert(
      [
        [ids.courant, 'Compte courant', false],
        [ids.chantier, 'Chantier Dupont', true],
        [ids.commun, 'Compte commun', true],
      ].map(([id, name, separated]) => ({
        ...base,
        id: id as string,
        name: name as string,
        direction: 'own',
        in_pulpe: false,
        separated_from_budget: separated as boolean,
      })),
    ),
  );
  await ok(
    admin.from('asset_snapshot').insert(
      [
        [ids.courant, 5000],
        [ids.chantier, 20000],
        [ids.commun, 4000],
      ].map(([assetId, value]) => ({
        user_id: userId,
        asset_id: assetId as string,
        value: `enc:${value}`,
        recorded_at: twoDaysAgo,
      })),
    ),
  );
  await ok(
    admin
      .from('template')
      .insert({ id: ids.template, user_id: userId, name: 'Mois' }),
  );
  await ok(
    admin.from('monthly_budget').insert({
      id: ids.budget,
      user_id: userId,
      template_id: ids.template,
      month,
      year,
      description: '',
    }),
  );
  await ok(
    admin.from('savings_goal').insert({
      id: ids.voyage,
      user_id: userId,
      name: 'Voyage',
      target_amount: 'enc:2000',
      target_date: '2099-12-01',
      status: 'ACTIVE',
      created_at: twoDaysAgo,
    }),
  );
  const line = { budget_id: ids.budget, recurrence: 'one_off' as const };
  await ok(
    admin.from('budget_line').insert([
      {
        ...line,
        id: ids.salaire,
        name: 'Salaire',
        amount: 'enc:6000',
        kind: 'income',
        account_id: ids.courant,
      },
      {
        ...line,
        id: ids.carreleur,
        name: 'Carreleur',
        amount: 'enc:3000',
        kind: 'expense',
        account_id: ids.chantier,
      },
      {
        ...line,
        id: ids.epargne,
        name: 'Épargne',
        amount: 'enc:500',
        kind: 'saving',
        account_id: ids.commun,
        savings_goal_id: ids.voyage,
        checked_at: new Date().toISOString(),
      },
    ]),
  );
});

afterAll(async () => {
  if (env) await admin.auth.admin.deleteUser(userId);
});

function assetHistory(assetId: string) {
  const useCase = new GetAssetHistoryUseCase(
    new SupabaseAssetRepository(provider, encryption, logger),
    {
      findSettings: async () => ({ currency: 'CHF' }),
    } as unknown as UserRepositoryPort,
    { getRate: async () => 1 } as unknown as ExchangeRatePort,
    logger,
  );
  return useCase.execute(assetId, { limit: 10 }, authUser);
}

describe('effects of a separated account (PUL-389)', () => {
  it('leaves the available on 6 000 and projects Chantier Dupont on 17 000 (CA10)', async () => {
    if (!env) return;

    const budgets = new SupabaseBudgetRepository(provider, encryption);
    const recalc = await budgets.fetchBudgetDataForRecalc(ids.budget);
    const page = await assetHistory(ids.chantier);

    expect(recalc.budgetLines.map((l) => l.id)).toEqual([ids.salaire]);
    expect(page.asset.value).toBe(20000);
    expect(page.monthEndProjection).toEqual({ month, year, value: 17000 });
  });

  it('puts 500 on the goal, takes it off Compte commun and keeps the available (CA31)', async () => {
    if (!env) return;

    const progress = new GetSavingsGoalProgressUseCase(
      new SupabaseSavingsGoalRepository(provider, encryption),
      new SupabaseBudgetTemplateRepository(
        provider,
        encryption,
        logger as never,
      ),
      logger,
    );
    const { computed } = await progress.execute(ids.voyage, authUser);
    const page = await assetHistory(ids.commun);
    const budgets = new SupabaseBudgetRepository(provider, encryption);
    const recalc = await budgets.fetchBudgetDataForRecalc(ids.budget);

    expect(computed.confirmed).toBe(500);
    expect(page.asset.value).toBe(3500);
    expect(
      recalc.budgetLines.map((l) => ({ kind: l.kind, amount: l.amount })),
    ).toEqual([{ kind: 'income', amount: 6000 }]);
  });
});

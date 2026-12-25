/**
 * « Son argent est sur » (PUL-391, decision A) against local Supabase: Chantier
 * Dupont (separated, 20 000) names the budget account its money is on. The
 * update accepts only what the shared `holdingAccount` list offers, and
 * `GET /v1/assets` returns the link. Amounts stay opaque (`enc:N`). The cases
 * run in order: each one starts from the state the previous left.
 */
import { beforeAll, expect, it } from 'bun:test';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { PrecomputedBudgetRecalculation } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { toNetWorthApi } from './infrastructure/mappers/asset.mapper';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';
import {
  createMockCurrencyService,
  createMockPinoLogger,
} from '@/test/test-mocks';

const logger = createMockPinoLogger();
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

describeWithDatabase('« Son argent est sur » (PUL-391)', (db) => {
  const encryption = fakeEncryption();

  let userId: string;
  let authUser: AuthenticatedUser;
  let update: UpdateAssetUseCase;
  let netWorth: GetNetWorthUseCase;

  async function storedLink(id: string): Promise<string | null> {
    const data = await ok(
      db.admin.from('asset').select('holding_account_id').eq('id', id).single(),
    );
    return data.holding_account_id;
  }

  /** `GET /v1/assets` as the controller maps it. */
  async function listedLinks(): Promise<Record<string, string | null>> {
    const api = toNetWorthApi(await netWorth.execute(authUser));
    return Object.fromEntries(
      api.assets.map((asset) => [asset.name, asset.holdingAccountId ?? null]),
    );
  }

  beforeAll(async () => {
    const user = await db.user();
    ({ id: userId, authUser } = user);
    const { provider } = user;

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
      db.admin
        .from('asset_category')
        .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
    );
    await ok(
      db.admin.from('asset').insert([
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
      db.admin.from('asset_snapshot').insert(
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
      {} as PrecomputedBudgetRecalculation,
      logger,
    );
    netWorth = new GetNetWorthUseCase(
      assets,
      createMockCurrencyService(),
      logger,
    );
  });

  it('links Chantier Dupont to Compte pro, lists it, then clears it', async () => {
    const linked = await update.execute(
      ids.chantier,
      { holdingAccountId: ids.pro },
      authUser,
    );

    expect(linked.holdingAccountId).toBe(ids.pro);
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
    await expect(
      update.execute(ids[account], { holdingAccountId: ids[holder] }, authUser),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(await storedLink(ids[account])).toBeNull();
  });

  it('keeps the link on a rename once the holder is archived', async () => {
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

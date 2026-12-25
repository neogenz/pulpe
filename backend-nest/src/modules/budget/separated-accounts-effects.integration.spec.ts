/**
 * PUL-389 (epic PUL-388) effects of a separated account's movements, on the
 * ticket's data set, in the current budget month: « Chantier Dupont » 20 000
 * with an unchecked « Carreleur » 3 000 (CA10), and « Compte commun » 4 000
 * with a checked savings line of 500 linked to « Voyage » (CA31).
 */
import { beforeAll, expect, it } from 'bun:test';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import { GetAssetHistoryUseCase } from '@modules/asset/application/get-asset-history.use-case';
import { SupabaseSavingsGoalRepository } from '@modules/savings-goal/infrastructure/persistence/supabase-savings-goal.repository';
import { GetSavingsGoalProgressUseCase } from '@modules/savings-goal/application/get-savings-goal-progress.use-case';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import {
  createMockCurrencyService,
  createMockPinoLogger,
} from '@/test/test-mocks';

// No pay day: the budget period is the calendar month, today's in the server.
const logger = createMockPinoLogger();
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

describeWithDatabase('effects of a separated account (PUL-389)', (db) => {
  const encryption = fakeEncryption();

  let userId: string;
  let provider: AuthenticatedSupabaseProvider;
  let authUser: AuthenticatedUser;

  beforeAll(async () => {
    ({ id: userId, authUser, provider } = await db.user());

    const base = {
      user_id: userId,
      category_id: ids.category,
      currency: 'CHF',
    };
    await ok(
      db.admin
        .from('asset_category')
        .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
    );
    await ok(
      db.admin.from('asset').insert(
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
      db.admin.from('asset_snapshot').insert(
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
      db.admin
        .from('template')
        .insert({ id: ids.template, user_id: userId, name: 'Mois' }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: ids.budget,
        user_id: userId,
        template_id: ids.template,
        month,
        year,
        description: '',
      }),
    );
    await ok(
      db.admin.from('savings_goal').insert({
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
      db.admin.from('budget_line').insert([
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

  function assetHistory(assetId: string) {
    const useCase = new GetAssetHistoryUseCase(
      new SupabaseAssetRepository(provider, encryption, logger),
      createMockCurrencyService(),
      logger,
    );
    return useCase.execute(assetId, { limit: 10 }, authUser);
  }

  it('leaves the available on 6 000 and projects Chantier Dupont on 17 000 (CA10)', async () => {
    const budgets = new SupabaseBudgetRepository(provider, encryption);
    const movements = await budgets.fetchMonthMovements({ ids: [ids.budget] });
    const budgetLines = movements.get(ids.budget)?.budgetLines ?? [];
    const page = await assetHistory(ids.chantier);

    expect(budgetLines.map((l) => l.id)).toEqual([ids.salaire]);
    expect(page.asset.value).toBe(20000);
    expect(page.monthEndProjection).toEqual({ month, year, value: 17000 });
  });

  it('puts 500 on the goal, takes it off Compte commun and keeps the available (CA31)', async () => {
    const progress = new GetSavingsGoalProgressUseCase(
      new SupabaseSavingsGoalRepository(provider, encryption),
      new SupabaseBudgetTemplateRepository(provider, encryption),
      logger,
    );
    const { computed } = await progress.execute(ids.voyage, authUser);
    const page = await assetHistory(ids.commun);
    const budgets = new SupabaseBudgetRepository(provider, encryption);
    const movements = await budgets.fetchMonthMovements({ ids: [ids.budget] });
    const budgetLines = movements.get(ids.budget)?.budgetLines ?? [];

    expect(computed.confirmed).toBe(500);
    expect(page.asset.value).toBe(3500);
    expect(
      budgetLines.map((l) => ({ kind: l.kind, amount: l.amount })),
    ).toEqual([{ kind: 'income', amount: 6000 }]);
  });
});

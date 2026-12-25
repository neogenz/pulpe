/**
 * PUL-392 (epic PUL-388) the counterpart of a prévision, on the ticket's data
 * set in the current budget month: « Compte courant » 5 000, « Livret » 10 000,
 * « Chantier Dupont » 20 000 and « Compte commun » 4 000 (both separated),
 * « Salaire » 6 000 on the Compte courant.
 */
import { beforeAll, expect, it } from 'bun:test';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { TablesInsert } from '@/types/database.types';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  assertCounterpartChoice,
  fetchSideAccounts,
} from '@common/utils/side-accounts';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import { GetAssetHistoryUseCase } from '@modules/asset/application/get-asset-history.use-case';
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
const nextMonth = month === 12 ? 1 : month + 1;
const nextYear = month === 12 ? year + 1 : year;
const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  courant: crypto.randomUUID(),
  livret: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  credit: crypto.randomUUID(),
  budget: crypto.randomUUID(),
};

const now = () => new Date().toISOString();

type Line = Partial<Omit<TablesInsert<'budget_line'>, 'amount'>> & {
  name: string;
  amount: number;
  kind: 'income' | 'expense' | 'saving';
};

const salaire: Line = {
  name: 'Salaire',
  amount: 6000,
  kind: 'income',
  account_id: ids.courant,
};

describeWithDatabase('counterpart of a prévision (PUL-392)', (db) => {
  const encryption = fakeEncryption();

  let client: DatabaseUser['client'];
  let userId: string;
  let provider: AuthenticatedSupabaseProvider;
  let authUser: AuthenticatedUser;
  let budgetId: string = ids.budget;

  beforeAll(async () => {
    ({ id: userId, client, authUser, provider } = await db.user());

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
          [ids.courant, 'Compte courant', 'own', false, 5000],
          [ids.livret, 'Livret', 'own', false, 10000],
          [ids.chantier, 'Chantier Dupont', 'own', true, 20000],
          [ids.commun, 'Compte commun', 'own', true, 4000],
          [ids.credit, 'Crédit auto', 'owe', false, 12000],
        ].map(([id, name, direction, separated]) => ({
          ...base,
          id: id as string,
          name: name as string,
          direction: direction as 'own' | 'owe',
          in_pulpe: false,
          separated_from_budget: separated as boolean,
        })),
      ),
    );
    await ok(
      db.admin.from('asset_snapshot').insert(
        [
          [ids.courant, 5000],
          [ids.livret, 10000],
          [ids.chantier, 20000],
          [ids.commun, 4000],
          [ids.credit, 12000],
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
  });

  /** Replaces the current month's lines; a `checked` line is pointed now. */
  async function setLines(lines: (Line & { checked?: boolean })[]) {
    await ok(db.admin.from('budget_line').delete().eq('budget_id', budgetId));
    await ok(
      db.admin.from('budget_line').insert(
        lines.map(({ checked, amount, ...line }) => ({
          budget_id: budgetId,
          recurrence: 'one_off' as const,
          ...line,
          amount: `enc:${amount}`,
          checked_at: checked ? now() : null,
        })),
      ),
    );
  }

  async function value(assetId: string): Promise<number> {
    const useCase = new GetAssetHistoryUseCase(
      new SupabaseAssetRepository(provider, encryption, logger),
      createMockCurrencyService(),
      logger,
    );
    return (await useCase.execute(assetId, { limit: 10 }, authUser)).asset
      .value;
  }

  async function budgetSide() {
    const budgets = new SupabaseBudgetRepository(provider, encryption);
    const months = await budgets.fetchMonthMovements({ ids: [budgetId] });
    return months.get(budgetId)?.budgetLines ?? [];
  }

  it('raises Compte commun by a Dépense « Versée sur » it, then lowers it by a Loyer (CA4)', async () => {
    await setLines([
      salaire,
      {
        name: 'Ma part du compte commun',
        amount: 1500,
        kind: 'expense',
        account_id: ids.courant,
        asset_id: ids.commun,
        checked: true,
      },
    ]);
    const first = {
      courant: await value(ids.courant),
      commun: await value(ids.commun),
    };
    await setLines([
      salaire,
      {
        name: 'Ma part du compte commun',
        amount: 1500,
        kind: 'expense',
        account_id: ids.courant,
        asset_id: ids.commun,
        checked: true,
      },
      {
        name: 'Loyer',
        amount: 2400,
        kind: 'expense',
        account_id: ids.commun,
        checked: true,
      },
    ]);
    const lines = await budgetSide();

    expect(first).toEqual({ courant: 3500, commun: 5500 });
    expect(await value(ids.commun)).toBe(3100);
    expect(lines.map((l) => l.kind).sort()).toEqual(['expense', 'income']);
    expect(lines.some((l) => l.kind === 'saving')).toBe(false);
  });

  it('refuses at the trigger an Épargne on a debt', async () => {
    const refused = db.admin.from('budget_line').insert({
      budget_id: budgetId,
      name: 'Remboursement',
      amount: 'enc:100',
      kind: 'saving',
      recurrence: 'one_off',
      asset_id: ids.credit,
    });
    const { error } = await refused;

    expect(error?.message).toContain('Asset direction does not match');
  });

  it('puts 2 000 on Chantier Dupont from an Épargne (CA6)', async () => {
    await setLines([
      salaire,
      {
        name: 'Épargne chantier',
        amount: 2000,
        kind: 'saving',
        account_id: ids.courant,
        asset_id: ids.chantier,
        checked: true,
      },
    ]);

    expect(await value(ids.chantier)).toBe(22000);
  });

  it('takes 3 000 off Chantier Dupont and puts it on Compte courant from a Revenu (CA7)', async () => {
    await setLines([
      {
        name: 'Retrait chantier',
        amount: 3000,
        kind: 'income',
        account_id: ids.courant,
        asset_id: ids.chantier,
        checked: true,
      },
    ]);

    expect(await value(ids.chantier)).toBe(17000);
    expect(await value(ids.courant)).toBe(8000);
  });

  it('brings Chantier Dupont from -5 000 back to 0 with a Dépense « Versée sur » it (CA8)', async () => {
    await setLines([
      {
        name: 'Charpente',
        amount: 25000,
        kind: 'expense',
        account_id: ids.chantier,
        checked: true,
      },
    ]);
    const below = await value(ids.chantier);
    await setLines([
      {
        name: 'Charpente',
        amount: 25000,
        kind: 'expense',
        account_id: ids.chantier,
        checked: true,
      },
      {
        name: 'Avance chantier',
        amount: 5000,
        kind: 'expense',
        account_id: ids.courant,
        asset_id: ids.chantier,
        checked: true,
      },
    ]);

    expect(below).toBe(-5000);
    expect(await value(ids.chantier)).toBe(0);
  });

  it('copies both counterparts from the template and shows Compte commun at 4 600 (CA5)', async () => {
    await ok(db.admin.from('monthly_budget').delete().eq('id', ids.budget));
    await ok(
      db.admin.from('template_line').insert(
        [
          ['Salaire', 6000, 'income', ids.courant, null],
          [
            'Ma part du compte commun',
            1500,
            'expense',
            ids.courant,
            ids.commun,
          ],
          ['Part de Hugo', 1500, 'income', ids.commun, null],
        ].map(([name, amount, kind, accountId, assetId]) => ({
          template_id: ids.template,
          name: name as string,
          amount: `enc:${amount}`,
          kind: kind as 'income' | 'expense',
          recurrence: 'fixed' as const,
          account_id: accountId as string,
          asset_id: assetId as string | null,
        })),
      ),
    );
    const data = await ok(
      db.admin.rpc('create_budget_from_template', {
        p_user_id: userId,
        p_template_id: ids.template,
        p_month: month,
        p_year: year,
        p_description: '',
      }),
    );
    budgetId = (data as { budget: { id: string } }).budget.id;
    await ok(
      db.admin
        .from('budget_line')
        .update({ checked_at: now() })
        .eq('budget_id', budgetId),
    );
    await ok(
      db.admin.from('budget_line').insert({
        budget_id: budgetId,
        name: 'Loyer',
        amount: 'enc:2400',
        kind: 'expense',
        recurrence: 'one_off',
        account_id: ids.commun,
        checked_at: now(),
      }),
    );

    const { data: copied } = await db.admin
      .from('budget_line')
      .select('name, account_id, asset_id')
      .eq('budget_id', budgetId)
      .eq('name', 'Ma part du compte commun')
      .single();
    const lines = await budgetSide();
    const available = lines.reduce(
      (sum, l) => sum + (l.kind === 'income' ? l.amount : -l.amount),
      0,
    );

    expect(copied).toEqual({
      name: 'Ma part du compte commun',
      account_id: ids.courant,
      asset_id: ids.commun,
    });
    expect(await value(ids.commun)).toBe(4600);
    expect(lines).toHaveLength(2);
    expect(available).toBe(4500);
  });

  it('keeps the counterpart of a Dépense once Compte commun is back in the budget (CA14)', async () => {
    await ok(
      db.admin
        .from('asset')
        .update({ separated_from_budget: false })
        .eq('id', ids.commun),
    );
    const data = await ok(
      db.admin.rpc('create_budget_from_template', {
        p_user_id: userId,
        p_template_id: ids.template,
        p_month: nextMonth,
        p_year: nextYear,
        p_description: '',
      }),
    );
    const { data: copied } = await db.admin
      .from('budget_line')
      .select('asset_id')
      .eq('budget_id', (data as { budget: { id: string } }).budget.id)
      .eq('name', 'Ma part du compte commun')
      .single();
    const accounts = () => fetchSideAccounts(client, userId);
    const stored = {
      kind: 'expense' as const,
      accountId: ids.courant,
      assetId: ids.commun,
    };

    expect(copied?.asset_id).toBe(ids.commun);
    await assertCounterpartChoice(accounts, { ...stored }, stored, {});
    await expect(
      assertCounterpartChoice(accounts, { ...stored }, null, {}),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
  });
});

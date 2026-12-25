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
import { afterAll, beforeAll, expect, it, setSystemTime } from 'bun:test';
import { BudgetFormulas, type TransactionCreate } from 'pulpe-shared';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import { ToggleBudgetLineCheckUseCase } from '@modules/budget-line/application/toggle-budget-line-check.use-case';
import type { SavingsGoalWithdrawalPolicyService } from '@modules/savings-goal/application/savings-goal-withdrawal-policy.service';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { CreateTransactionUseCase } from '@modules/transaction/application/create-transaction.use-case';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { toNetWorthApi } from './infrastructure/mappers/asset.mapper';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { CreateAssetUseCase } from './application/create-asset.use-case';
import { GetAssetBudgetImpactUseCase } from './application/get-asset-budget-impact.use-case';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { RecordAssetSnapshotsUseCase } from './application/record-asset-snapshots.use-case';
import { UpdateAssetUseCase } from './application/update-asset.use-case';
import {
  createMockCurrencyService,
  createMockPinoLogger,
} from '@/test/test-mocks';

const logger = createMockPinoLogger();

const persisted: string[] = [];

const ids = {
  category: crypto.randomUUID(),
  template: crypto.randomUUID(),
  comptePro: crypto.randomUUID(),
  chantier: crypto.randomUUID(),
  commun: crypto.randomUUID(),
  september: crypto.randomUUID(),
  october: crypto.randomUUID(),
  november: crypto.randomUUID(),
  salaire: crypto.randomUUID(),
  loyer: crypto.randomUUID(),
};

describeWithDatabase(
  'a comparison that does not count separated money (PUL-391)',
  (db) => {
    const encryption = fakeEncryption();

    let userId: string;
    let authUser: AuthenticatedUser;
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
        await budgets.fetchBudgets(),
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

    /** The links `GET /v1/assets` lists, as the controller maps them. */
    async function listedLinks(): Promise<Record<string, string | null>> {
      const api = toNetWorthApi(await netWorth.execute(authUser));
      return Object.fromEntries(
        api.assets.map((asset) => [asset.name, asset.holdingAccountId ?? null]),
      );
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
      const data = await ok(
        db.admin
          .from('monthly_budget')
          .select('ending_balance')
          .in('id', budgetIds),
      );
      return data.map((row) => row.ending_balance ?? 'null');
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
        archived_at: null,
      };
      await ok(
        db.admin
          .from('asset_category')
          .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
      );
      await ok(
        db.admin.from('asset').insert([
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
        db.admin.from('asset_snapshot').insert(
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
        db.admin.from('template').insert({
          id: ids.template,
          user_id: userId,
          name: 'Mois',
          is_default: false,
        }),
      );
      await ok(
        db.admin.from('monthly_budget').insert({
          id: ids.november,
          user_id: userId,
          template_id: ids.template,
          month: 11,
          year: 2026,
          description: '',
        }),
      );
      const line = {
        recurrence: 'fixed' as const,
        is_manually_adjusted: false,
      };
      await ok(
        db.admin.from('budget_line').insert([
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
        db.admin
          .from('user_default_account')
          .insert({ user_id: userId, asset_id: ids.comptePro }),
      );

      assets = new SupabaseAssetRepository(provider, encryption, logger);
      budgets = new SupabaseBudgetRepository(provider, encryption);
      recalculation = new RecalculateBudgetBalancesUseCase(budgets, logger);
      const spy = {
        recalculate: (budgetIds: readonly string[]) =>
          recalculation.recalculate(budgetIds),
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
      createAsset = new CreateAssetUseCase(assets, recalculation, logger);
      update = new UpdateAssetUseCase(assets, spy, logger);
      impact = new GetAssetBudgetImpactUseCase(assets, recalculation, logger);
      netWorth = new GetNetWorthUseCase(
        assets,
        createMockCurrencyService(),
        logger,
      );
      createTransaction = new CreateTransactionUseCase(
        transactions,
        {
          overrideExchangeRate: async <T>(dto: T) => dto,
        } as unknown as CurrencyService,
        recalculation,
        {} as SavingsGoalWithdrawalPolicyService,
        new SupabaseUserRepository(provider, {} as SupabaseService, logger),
        logger,
      );
      toggleTransaction = new ToggleTransactionCheckUseCase(
        transactions,
        logger,
      );
      toggleLine = new ToggleBudgetLineCheckUseCase(
        new SupabaseBudgetLineRepository(provider, encryption, logger),
        logger,
      );
      recordSnapshots = new RecordAssetSnapshotsUseCase(assets, logger);

      await recalculation.recalculate([ids.november]);
      setSystemTime(new Date('2026-11-24T10:00:00+01:00'));
    });

    afterAll(() => void setSystemTime());

    it('starts as the ticket says: Compte pro 5 000, Chantier 20 000, Compte commun 3 000, checked balance 5 000', async () => {
      expect(await values()).toEqual({
        'Compte pro': 5000,
        'Chantier Dupont': 20000,
        'Compte commun': 3000,
      });
      expect((await november()).checked).toBe(5000);
    });

    it('refuses to follow Chantier or to create a followed separated account, and writes nothing (CA1)', async () => {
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
      expect(
        (await assets.findAll()).map((asset) => asset.name).sort(),
      ).toEqual(['Chantier Dupont', 'Compte commun', 'Compte pro']);
    });

    it('ends a comparison by following Compte pro only: its 5 000 stays (CA9)', async () => {
      await update.execute(ids.comptePro, { inPulpe: true }, authUser);

      expect((await values())['Compte pro']).toBe(5000);
    });

    it('moves Chantier to 15 000, then 12 000, and nothing on the budget side (CA5, CA8)', async () => {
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
      await toggleLine.execute(ids.loyer, authUser);
      expect((await values())['Compte pro']).toBe(3500);
      expect((await november()).checked).toBe(3500);

      // Unchecked again, so the next cases start from the ticket's 5 000.
      await toggleLine.execute(ids.loyer, authUser);
      expect((await values())['Compte pro']).toBe(5000);
    });

    it('leaves a gap sent with « Aucun » without account: Compte pro stays 5 000 (CA10, apps v0.67.0)', async () => {
      const before = await november();

      const gap = await noteGap(null);

      expect(gap.accountId).toBeNull();
      expect((await values())['Compte pro']).toBe(5000);
      expect((await november()).available).toBe(before.available - 60);
    });

    it('leaves a gap without account when there is no default account: Compte pro stays 5 000 (CA10)', async () => {
      await ok(
        db.admin.from('user_default_account').delete().eq('user_id', userId),
      );

      const gap = await noteGap();
      await ok(
        db.admin
          .from('user_default_account')
          .insert({ user_id: userId, asset_id: ids.comptePro }),
      );

      expect(gap.accountId).toBeNull();
      expect((await values())['Compte pro']).toBe(5000);
    });

    it('puts the gap of 60 sent without account on Compte pro: 4 940, available −60 (CA10)', async () => {
      const before = await november();

      const gap = await noteGap();

      expect(gap.accountId).toBe(ids.comptePro);
      expect((await values())['Compte pro']).toBe(4940);
      expect((await november()).available).toBe(before.available - 60);
    });

    it('counts the gap once when an app installed before PUL-378 then records the typed 24 940', async () => {
      await recordSnapshots.execute(
        { items: [{ assetId: ids.comptePro, value: 24940 }] },
        authUser,
      );

      expect((await values())['Compte pro']).toBe(24940);
    });

    it('recomputes the past months when Compte pro is separated, stops following it, and does not follow it back (PUL-391 CA1)', async () => {
      const past = [ids.september, ids.october];
      await ok(
        db.admin.from('monthly_budget').insert(
          past.map((id, index) => ({
            id,
            user_id: userId,
            template_id: ids.template,
            month: 9 + index,
            year: 2026,
            description: '',
            ending_balance: 'enc:-1500',
          })),
        ),
      );
      await ok(
        db.admin.from('budget_line').insert(
          past.map((id) => ({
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
      persisted.length = 0;

      const preview = await impact.execute(ids.comptePro, true, authUser);
      const separated = await update.execute(
        ids.comptePro,
        { separatedFromBudget: true },
        authUser,
      );

      // Salaire, Loyer and the gap of 60 in November, one Loyer per past month.
      expect(preview).toMatchObject({
        movementCount: 5,
        firstMonth: { month: 9, year: 2026 },
        lastMonth: { month: 11, year: 2026 },
      });
      expect(separated.inPulpe).toBe(false);
      expect(await stored(ids.comptePro)).toMatchObject({ inPulpe: false });
      expect(persisted.sort()).toEqual([...past, ids.november].sort());
      expect(await endingBalances(past)).toEqual(['enc:0', 'enc:0']);

      const back = await update.execute(
        ids.comptePro,
        { separatedFromBudget: false },
        authUser,
      );

      expect(back.inPulpe).toBe(false);
      expect(await endingBalances(past)).toEqual(['enc:-1500', 'enc:-1500']);
    });

    it('links Chantier Dupont to the account its money is on, lists it, then clears it (PUL-391)', async () => {
      const linked = await update.execute(
        ids.chantier,
        { holdingAccountId: ids.comptePro },
        authUser,
      );

      expect(linked.holdingAccountId).toBe(ids.comptePro);
      expect(await listedLinks()).toMatchObject({
        'Chantier Dupont': ids.comptePro,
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

    it('keeps the link on a rename once the account holding the money is archived (PUL-391)', async () => {
      await update.execute(
        ids.chantier,
        { holdingAccountId: ids.comptePro },
        authUser,
      );
      await update.execute(ids.comptePro, { archived: true }, authUser);

      const renamed = await update.execute(
        ids.chantier,
        { name: 'Chantier Dupont SA' },
        authUser,
      );
      const resent = await update.execute(
        ids.chantier,
        { name: 'Chantier Dupont', holdingAccountId: ids.comptePro },
        authUser,
      );

      expect(renamed.holdingAccountId).toBe(ids.comptePro);
      expect(resent.holdingAccountId).toBe(ids.comptePro);
    });
  },
);

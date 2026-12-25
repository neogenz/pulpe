/**
 * « Cet argent compte-t-il déjà dans ton budget ? » (PUL-393) and « Son argent
 * est sur » at creation (PUL-391) against local Supabase, on 12 November 2026:
 * November holds Salaire 5 000 checked and Prime 1 000 unchecked, so its
 * available is 6 000 and its checked balance 5 000; Compte courant (followed)
 * and Compte pro are entered at 5 000 after the salary. Amounts stay opaque
 * (`enc:N`). The cases run in order: each one starts from the state the
 * previous left.
 */
import { afterAll, beforeAll, expect, it, setSystemTime } from 'bun:test';
import { type AssetCreate, BudgetFormulas } from 'pulpe-shared';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { FindBudgetWithDetailsUseCase } from '@modules/budget/application/find-budget-with-details.use-case';
import { separatedSections } from '@modules/budget/domain/separated-sections';
import { SupabaseAssetRepository } from './infrastructure/persistence/supabase-asset.repository';
import { toNetWorthApi } from './infrastructure/mappers/asset.mapper';
import type { AssetHistoryEntry } from './domain/asset.entity';
import { GetNetWorthUseCase } from './application/get-net-worth.use-case';
import { GetAssetHistoryUseCase } from './application/get-asset-history.use-case';
import { CreateAssetUseCase } from './application/create-asset.use-case';
import {
  createMockCurrencyService,
  createMockPinoLogger,
} from '@/test/test-mocks';

const logger = createMockPinoLogger();
const RULE = { code: 'ERR_BUSINESS_RULE_VIOLATION' };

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

describeWithDatabase(
  'a separated account at creation (PUL-391, PUL-393)',
  (db) => {
    const encryption = fakeEncryption();

    let client: DatabaseUser['client'];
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

    async function linesVersées(assetId: string) {
      return ok(
        db.admin.from('budget_line').select('*').eq('asset_id', assetId),
      );
    }

    async function storedEndingBalance(): Promise<string | null> {
      const data = await ok(
        db.admin
          .from('monthly_budget')
          .select('ending_balance')
          .eq('id', ids.november)
          .single(),
      );
      return data.ending_balance;
    }

    async function historyOf(id: string): Promise<AssetHistoryEntry[]> {
      return (await assetHistory.execute(id, { limit: 20 }, authUser)).entries;
    }

    /** The owner's accounts, lines and transfers: a refusal leaves them as they were. */
    async function written(): Promise<number[]> {
      return Promise.all(
        (['asset', 'budget_line', 'asset_transfer'] as const).map(
          async (table) => {
            const { count, error } = await client
              .from(table)
              .select('id', { count: 'exact', head: true });
            if (error) throw error;
            return count ?? 0;
          },
        ),
      );
    }

    beforeAll(async () => {
      const owner = await db.user();
      ({ id: userId, client, authUser } = owner);
      const { provider } = owner;
      otherUserId = (await db.user()).id;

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
        db.admin.from('asset_category').insert([
          { id: ids.category, user_id: userId, name: 'Comptes' },
          { id: ids.otherCategory, user_id: otherUserId, name: 'Comptes' },
        ]),
      );
      await ok(
        db.admin.from('asset').insert([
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
        db.admin.from('asset_snapshot').insert(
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
      const income = {
        budget_id: ids.november,
        kind: 'income',
        recurrence: 'one_off',
        is_manually_adjusted: false,
      } as const;
      await ok(
        db.admin.from('budget_line').insert([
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
      const rates = createMockCurrencyService();
      netWorth = new GetNetWorthUseCase(assets, rates, logger);
      assetHistory = new GetAssetHistoryUseCase(assets, rates, logger);
      budgetDetails = new FindBudgetWithDetailsUseCase(budgets, logger);
      createAsset = new CreateAssetUseCase(assets, recalculation, logger);

      await recalculation.recalculate([ids.november]);
      setSystemTime(new Date('2026-11-12T10:00:00+01:00'));
    });

    afterAll(() => void setSystemTime());

    let martinId: string;
    let versée: { id: string };

    it('starts as the ticket says: 5 000 on each account, 6 000 available, 5 000 checked', async () => {
      const of = await values();

      expect([of(ids.courant), of(ids.pro)]).toEqual([5000, 5000]);
      expect(await november()).toEqual({ available: 6000, checked: 5000 });
      expect(await storedEndingBalance()).toBe('enc:6000');
    });

    it('creates Chantier Dupont unfunded with its money on Compte pro: the budget is untouched', async () => {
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
      const listed = toNetWorthApi(
        await netWorth.execute(authUser),
      ).assets.find((asset) => asset.id === dupont.id);
      expect(dupont.holdingAccountId).toBe(ids.pro);
      expect(listed?.holdingAccountId).toBe(ids.pro);
      expect([of(dupont.id), of(ids.pro)]).toEqual([20000, 5000]);
      expect((await november()).available).toBe(6000);
    });

    it('answers « Oui » for Chantier Martin: a checked Dépense in November, no creation line, the month refreshed', async () => {
      const [, , transfersBefore] = await written();
      const linesBefore = (await budgetDetails.execute(ids.november, authUser))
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
      expect(details.budgetLines).toHaveLength(linesBefore + 1);
      expect(details.budgetLines.map((line) => line.id)).toContain(versée.id);
    });

    it('shows the starting entry at 0 then the Dépense +3 000 in its history', async () => {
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
      await ok(
        db.admin
          .from('budget_line')
          .update({ amount: 'enc:3500' })
          .eq('id', versée.id),
      );
      const raised = await values();
      const raisedMonth = await november();
      await ok(db.admin.from('budget_line').delete().eq('id', versée.id));
      const removed = await values();

      expect([raised(ids.courant), raised(martinId)]).toEqual([1500, 3500]);
      expect(raisedMonth.available).toBe(2500);
      expect([removed(ids.courant), removed(martinId)]).toEqual([5000, 0]);
      expect((await november()).available).toBe(6000);
    });

    it('answers « Non »: the creation line of PUL-393 CA11, the budget untouched', async () => {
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
  },
);

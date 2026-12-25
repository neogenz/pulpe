/**
 * Decision D of PUL-391 against local Supabase: the comparison of November
 * reads what is left to point on the separated accounts in the months before.
 * Chantier Dupont (separated, 20 000 on the 1st of October) holds in October
 * « Carreleur » 3 000 unchecked and the prévision « Peintre » 1 000; the
 * archived « Ancien chantier » holds in September a checked prévision « Bois »
 * with an unchecked real. Amounts stay opaque (`enc:N`). The cases run in
 * order: each one starts from the state the previous left.
 */
import { beforeAll, expect, it } from 'bun:test';
import { earlierSeparatedMovementsResponseSchema } from 'pulpe-shared';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseAssetRepository } from '@modules/asset/infrastructure/persistence/supabase-asset.repository';
import { GetNetWorthUseCase } from '@modules/asset/application/get-net-worth.use-case';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import { ToggleBudgetLineCheckUseCase } from '@modules/budget-line/application/toggle-budget-line-check.use-case';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import { ListEarlierSeparatedMovementsUseCase } from './application/list-earlier-separated-movements.use-case';
import {
  createMockCurrencyService,
  createMockPinoLogger,
} from '@/test/test-mocks';

const logger = createMockPinoLogger();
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

describeWithDatabase(
  'earlier separated movements (PUL-391 decision D)',
  (db) => {
    const encryption = fakeEncryption();

    let userId: string;
    let otherUserId: string;
    let authUser: AuthenticatedUser;
    let earlier: ListEarlierSeparatedMovementsUseCase;
    let netWorth: GetNetWorthUseCase;
    let toggleMovement: ToggleTransactionCheckUseCase;
    let togglePrevision: ToggleBudgetLineCheckUseCase;

    /** What `GET /v1/budgets/:id/earlier-separated-movements` answers. */
    async function earlierMonths(budgetId: string) {
      return earlierSeparatedMovementsResponseSchema.parse({
        success: true,
        data: await earlier.execute(budgetId, authUser),
      }).data;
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
      const user = await db.user();
      ({ id: userId, authUser } = user);
      const { provider } = user;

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
        db.admin
          .from('asset_category')
          .insert({ id: ids.category, user_id: userId, name: 'Comptes' }),
      );
      await ok(
        db.admin.from('asset').insert([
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
        db.admin.from('asset_snapshot').insert(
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
          db.admin.from('template').insert({
            id: template,
            user_id: owner,
            name: 'Mois',
            is_default: false,
          }),
        );
      }
      const { data: otherTemplate } = await db.admin
        .from('template')
        .select('id')
        .eq('user_id', otherUserId)
        .single();
      await ok(
        db.admin.from('monthly_budget').insert([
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
      const line = {
        recurrence: 'one_off' as const,
        is_manually_adjusted: false,
      };
      await ok(
        db.admin.from('budget_line').insert([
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
        db.admin.from('transaction').insert([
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
        createMockCurrencyService(),
        logger,
      );
      toggleMovement = new ToggleTransactionCheckUseCase(
        new SupabaseTransactionRepository(provider, encryption, logger),
        logger,
      );
      togglePrevision = new ToggleBudgetLineCheckUseCase(
        new SupabaseBudgetLineRepository(provider, encryption, logger),
        logger,
      );
    });

    it('offers in November only the earlier months, newest first, with nothing checked nor on the budget side', async () => {
      const months = await earlierMonths(ids.november);

      expect(months.map((m) => m.budgetId)).toEqual([
        ids.october,
        ids.september,
      ]);
      expect(await offered(ids.november)).toEqual([
        ['10/2026', [['Chantier Dupont', ['Peintre'], ['Carreleur']]]],
        ['9/2026', [['Ancien chantier', ['Bois'], ['Planches']]]],
      ]);
    });

    it('offers nothing before the first month', async () => {
      expect(await earlierMonths(ids.september)).toEqual([]);
    });

    it.each([
      ['another user’s budget', () => ids.otherBudget],
      ['an unknown budget', () => crypto.randomUUID()],
    ])('answers 404 for %s', async (_, budgetId) => {
      await expect(earlier.execute(budgetId(), authUser)).rejects.toMatchObject(
        {
          code: 'ERR_BUDGET_NOT_FOUND',
        },
      );
    });

    it('moves Chantier Dupont when Carreleur then Peintre are pointed, and stops offering them', async () => {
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
  },
);

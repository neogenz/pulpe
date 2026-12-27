/**
 * PUL-12 — savings_goal DB behaviour on the real local Postgres.
 *   - CA5: deleting a goal unlinks tagged budget_line + template_line rows
 *     (savings_goal_id -> null) via FK ON DELETE SET NULL; no prévision deleted.
 *   - CA7: RLS isolates savings_goal by user_id (a foreign user cannot read it).
 */
import { expect, it } from 'bun:test';
import {
  getBudgetPeriodForDate,
  savingsGoalCreateSchema,
  type SavingsGoalDeletionImpact,
} from 'pulpe-shared';
import {
  describeWithDatabase,
  type DatabaseUser,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { BulkTemplateLineOperationsUseCase } from '@modules/budget-template/application/bulk-template-line-operations.use-case';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { CurrencyService } from '@modules/currency/currency.service';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { CreateSavingsGoalUseCase } from './application/create-savings-goal.use-case';
import { SupabaseSavingsGoalRepository } from './infrastructure/persistence/supabase-savings-goal.repository';

const logger = createMockPinoLogger();

function shiftPeriod(
  period: { month: number; year: number },
  delta: number,
): { month: number; year: number } {
  const index = period.year * 12 + period.month - 1 + delta;
  return {
    year: Math.floor(index / 12),
    month: (index % 12) + 1,
  };
}

interface DeletionSeed {
  user: DatabaseUser;
  goalId: string;
  templateLineId: string;
  budgetIds: string[];
  budgetLineIds: string[];
  transactionId: string;
}

describeWithDatabase('PUL-12 — savings_goal DB integration', (db) => {
  const encryption = fakeEncryption();

  function createUseCaseFor(user: DatabaseUser): {
    useCase: CreateSavingsGoalUseCase;
    authUser: AuthenticatedUser;
    spreadCalls: unknown[][];
    recalculatedBudgetIds: string[];
  } {
    const { authUser, provider } = user;
    const savingsGoalRepo = new SupabaseSavingsGoalRepository(
      provider,
      encryption,
    );
    const templateRepo = new SupabaseBudgetTemplateRepository(
      provider,
      encryption,
    );
    const budgetRepo = new SupabaseBudgetRepository(provider, encryption);
    const spreadCalls: unknown[][] = [];
    const spread = {
      fanOut: async (...args: unknown[]) => {
        spreadCalls.push(args);
        return {
          spreadGroupId: 'unexpected-spread',
          lines: [],
          createdBudgets: [],
          skippedMonths: [],
        };
      },
    } as unknown as CreateBudgetLineSpreadUseCase;
    const recalculatedBudgetIds: string[] = [];
    const recalculation = doubleOf<RecalculateBudgetBalancesUseCase>({
      recalculate: async (budgetIds) => {
        recalculatedBudgetIds.push(...budgetIds);
        return [];
      },
    });
    const bulkOperations = new BulkTemplateLineOperationsUseCase(
      templateRepo,
      new SupabaseUserRepository(provider, {} as SupabaseService, logger),
      new CurrencyService(logger),
      recalculation,
      budgetRepo,
      logger,
    );

    return {
      useCase: new CreateSavingsGoalUseCase(
        savingsGoalRepo,
        spread,
        templateRepo,
        bulkOperations,
        logger,
      ),
      authUser,
      spreadCalls,
      recalculatedBudgetIds,
    };
  }

  async function seedDeletionImpact(budgetCount = 1): Promise<DeletionSeed> {
    const user = await db.user();
    const goalId = crypto.randomUUID();
    const templateId = crypto.randomUUID();
    const templateLineId = crypto.randomUUID();
    const budgetIds = Array.from({ length: budgetCount }, () =>
      crypto.randomUUID(),
    );
    const budgetLineIds = Array.from({ length: budgetCount }, () =>
      crypto.randomUUID(),
    );
    const transactionId = crypto.randomUUID();

    const inserts = await Promise.all([
      db.admin.from('savings_goal').insert({
        id: goalId,
        user_id: user.id,
        name: 'Maison',
        target_amount: 'enc:10000',
        target_date: '2099-01-01',
        status: 'ACTIVE',
      }),
      db.admin.from('template').insert({
        id: templateId,
        user_id: user.id,
        name: 'Mois Type',
        is_default: true,
      }),
    ]);
    for (const result of inserts) expect(result.error).toBeNull();

    const templateLine = await db.admin.from('template_line').insert({
      id: templateLineId,
      template_id: templateId,
      name: 'Épargne maison',
      amount: 'enc:100',
      kind: 'saving',
      recurrence: 'fixed',
      savings_goal_id: goalId,
    });
    expect(templateLine.error).toBeNull();

    const budgets = await db.admin.from('monthly_budget').insert(
      budgetIds.map((id, index) => ({
        id,
        user_id: user.id,
        template_id: templateId,
        month: (index % 12) + 1,
        year: 2090 + Math.floor(index / 12),
        description: '',
      })),
    );
    expect(budgets.error).toBeNull();

    const lines = await db.admin.from('budget_line').insert(
      budgetLineIds.map((id, index) => ({
        id,
        budget_id: budgetIds[index],
        template_line_id: templateLineId,
        name: `Épargne ${index + 1}`,
        amount: 'enc:100',
        kind: 'saving' as const,
        recurrence: 'fixed' as const,
        is_manually_adjusted: false,
        savings_goal_id: goalId,
      })),
    );
    expect(lines.error).toBeNull();

    const transaction = await db.admin.from('transaction').insert({
      id: transactionId,
      budget_id: budgetIds[0],
      budget_line_id: budgetLineIds[0],
      name: 'Virement',
      amount: 'enc:50',
      kind: 'saving',
      transaction_date: '2090-01-05T00:00:00Z',
    });
    expect(transaction.error).toBeNull();

    return {
      user,
      goalId,
      templateLineId,
      budgetIds,
      budgetLineIds,
      transactionId,
    };
  }

  const getDeletionImpact = ({
    user,
    goalId,
  }: DeletionSeed): Promise<SavingsGoalDeletionImpact> =>
    new SupabaseSavingsGoalRepository(
      user.provider,
      encryption,
    ).getDeletionImpact(goalId);

  it('wires name-only and undated recurring creation through the real repositories', async () => {
    const user = await db.user();

    const templateId = crypto.randomUUID();
    const currentPeriod = getBudgetPeriodForDate(new Date(), null);
    const pastPeriod = shiftPeriod(currentPeriod, -1);
    const futurePeriod = shiftPeriod(currentPeriod, 1);
    const pastBudgetId = crypto.randomUUID();
    const currentBudgetId = crypto.randomUUID();
    const futureBudgetId = crypto.randomUUID();

    const templateInsert = await db.admin.from('template').insert({
      id: templateId,
      user_id: user.id,
      name: 'Mois type',
      is_default: true,
    });
    expect(templateInsert.error).toBeNull();
    const budgetsInsert = await db.admin.from('monthly_budget').insert([
      {
        id: pastBudgetId,
        user_id: user.id,
        template_id: templateId,
        ...pastPeriod,
        description: '',
      },
      {
        id: currentBudgetId,
        user_id: user.id,
        template_id: templateId,
        ...currentPeriod,
        description: '',
      },
      {
        id: futureBudgetId,
        user_id: user.id,
        template_id: templateId,
        ...futurePeriod,
        description: '',
      },
    ]);
    expect(budgetsInsert.error).toBeNull();

    const harness = createUseCaseFor(user);
    const nameOnly = await harness.useCase.execute(
      savingsGoalCreateSchema.parse({ name: 'Matelas' }),
      harness.authUser,
    );

    const nameOnlyTemplateLines = await user.client
      .from('template_line')
      .select('id')
      .eq('savings_goal_id', nameOnly.id);
    const nameOnlyBudgetLines = await user.client
      .from('budget_line')
      .select('id')
      .eq('savings_goal_id', nameOnly.id);
    expect(nameOnlyTemplateLines.error).toBeNull();
    expect(nameOnlyTemplateLines.data).toEqual([]);
    expect(nameOnlyBudgetLines.error).toBeNull();
    expect(nameOnlyBudgetLines.data).toEqual([]);

    const recurring = await harness.useCase.execute(
      savingsGoalCreateSchema.parse({
        name: 'Voyage',
        monthlyContribution: 250,
      }),
      harness.authUser,
    );

    const templateLines = await user.client
      .from('template_line')
      .select('id, template_id, savings_goal_id, kind, recurrence')
      .eq('savings_goal_id', recurring.id);
    expect(templateLines.error).toBeNull();
    expect(templateLines.data).toHaveLength(1);
    expect(templateLines.data?.[0]).toMatchObject({
      template_id: templateId,
      savings_goal_id: recurring.id,
      kind: 'saving',
      recurrence: 'fixed',
    });

    const budgetLines = await user.client
      .from('budget_line')
      .select('budget_id, template_line_id, savings_goal_id, kind, recurrence')
      .eq('savings_goal_id', recurring.id);
    expect(budgetLines.error).toBeNull();
    expect(budgetLines.data?.map((line) => line.budget_id).sort()).toEqual(
      [currentBudgetId, futureBudgetId].sort(),
    );
    expect(
      budgetLines.data?.every(
        (line) =>
          line.template_line_id === templateLines.data?.[0]?.id &&
          line.kind === 'saving' &&
          line.recurrence === 'fixed',
      ),
    ).toBe(true);
    expect(
      budgetLines.data?.some((line) => line.budget_id === pastBudgetId),
    ).toBe(false);
    expect(harness.spreadCalls).toEqual([]);
    expect(harness.recalculatedBudgetIds.sort()).toEqual(
      [currentBudgetId, futureBudgetId].sort(),
    );

    const futureStart = `${futurePeriod.year}-${String(
      futurePeriod.month,
    ).padStart(2, '0')}-15`;
    const futureRecurring = await harness.useCase.execute(
      savingsGoalCreateSchema.parse({
        name: 'Projet futur',
        startDate: futureStart,
        monthlyContribution: 125,
      }),
      harness.authUser,
    );
    const futureRecurringLines = await user.client
      .from('budget_line')
      .select('budget_id')
      .eq('savings_goal_id', futureRecurring.id);
    expect(futureRecurringLines.error).toBeNull();
    expect(futureRecurringLines.data?.map((line) => line.budget_id)).toEqual([
      futureBudgetId,
    ]);
  });

  it('CA5: deleting a goal unlinks tagged lines, deletes no prévision', async () => {
    const user = await db.user();

    const templateId = crypto.randomUUID();
    const templateLineId = crypto.randomUUID();
    const goalId = crypto.randomUUID();
    const budgetId = crypto.randomUUID();
    const budgetLineId = crypto.randomUUID();

    await db.admin.from('savings_goal').insert({
      id: goalId,
      user_id: user.id,
      name: 'Maison',
      target_amount: 'enc',
      target_date: '2099-01-01',
      status: 'ACTIVE',
    });
    await db.admin.from('template').insert({
      id: templateId,
      user_id: user.id,
      name: 'T',
      is_default: false,
    });
    await db.admin.from('template_line').insert({
      id: templateLineId,
      template_id: templateId,
      name: 'Épargne',
      amount: 'enc',
      kind: 'saving',
      recurrence: 'fixed',
      savings_goal_id: goalId,
    });
    await db.admin.from('monthly_budget').insert({
      id: budgetId,
      user_id: user.id,
      template_id: templateId,
      month: 1,
      year: 2099,
      description: '',
    });
    await db.admin.from('budget_line').insert({
      id: budgetLineId,
      budget_id: budgetId,
      template_line_id: templateLineId,
      name: 'Épargne',
      amount: 'enc',
      kind: 'saving',
      recurrence: 'fixed',
      is_manually_adjusted: false,
      savings_goal_id: goalId,
    });

    const { error: delError } = await db.admin
      .from('savings_goal')
      .delete()
      .eq('id', goalId);
    expect(delError).toBeNull();

    const bl = await db.admin
      .from('budget_line')
      .select('id, savings_goal_id')
      .eq('id', budgetLineId)
      .single();
    expect(bl.data?.id).toBe(budgetLineId); // still exists
    expect(bl.data?.savings_goal_id).toBeNull(); // unlinked

    const tl = await db.admin
      .from('template_line')
      .select('id, savings_goal_id')
      .eq('id', templateLineId)
      .single();
    expect(tl.data?.id).toBe(templateLineId); // still exists
    expect(tl.data?.savings_goal_id).toBeNull(); // unlinked
  });

  it('CA7: RLS isolates savings_goal by user_id', async () => {
    const owner = await db.user();
    const other = await db.user();

    const goalId = crypto.randomUUID();
    await db.admin.from('savings_goal').insert({
      id: goalId,
      user_id: owner.id,
      name: 'Privé',
      target_amount: 'enc',
      target_date: '2099-01-01',
      status: 'ACTIVE',
    });

    const ownerView = await owner.client
      .from('savings_goal')
      .select('id')
      .eq('id', goalId);
    expect(ownerView.data?.length).toBe(1); // owner sees it

    const otherView = await other.client
      .from('savings_goal')
      .select('id')
      .eq('id', goalId);
    expect(otherView.data?.length ?? 0).toBe(0); // foreign user blocked by RLS
  });

  it('CA7: foreign goals cannot be linked to owned template or budget lines', async () => {
    const owner = await db.user();
    const other = await db.user();

    const templateId = crypto.randomUUID();
    const budgetId = crypto.randomUUID();
    const foreignGoalId = crypto.randomUUID();

    await db.admin.from('template').insert({
      id: templateId,
      user_id: owner.id,
      name: 'Owner template',
      is_default: false,
    });
    await db.admin.from('monthly_budget').insert({
      id: budgetId,
      user_id: owner.id,
      template_id: templateId,
      month: 4,
      year: 2099,
      description: '',
    });
    await db.admin.from('savings_goal').insert({
      id: foreignGoalId,
      user_id: other.id,
      name: 'Foreign goal',
      target_amount: 'enc',
      target_date: '2099-01-01',
      status: 'ACTIVE',
    });

    const templateLine = await owner.client.from('template_line').insert({
      template_id: templateId,
      name: 'Épargne étrangère',
      amount: 'enc',
      kind: 'saving',
      recurrence: 'fixed',
      savings_goal_id: foreignGoalId,
      description: '',
    });
    expect(templateLine.error).not.toBeNull();

    const budgetLine = await owner.client.from('budget_line').insert({
      budget_id: budgetId,
      name: 'Épargne étrangère',
      amount: 'enc',
      kind: 'saving',
      recurrence: 'fixed',
      is_manually_adjusted: false,
      savings_goal_id: foreignGoalId,
    });
    expect(budgetLine.error).not.toBeNull();
  });

  it.each([
    ['goal_only', true, true, true, null],
    ['goal_and_forecasts', false, false, true, null],
    ['goal_forecasts_and_transactions', false, false, false, null],
  ] as const)(
    'PUL-319: %s applies the exact deletion scope',
    async (
      mode,
      keepsTemplateLine,
      keepsBudgetLine,
      keepsTransaction,
      expectedGoalLink,
    ) => {
      const seed = await seedDeletionImpact();
      const impact = await getDeletionImpact(seed);

      const { data, error } = await seed.user.client.rpc(
        'apply_savings_goal_deletion',
        {
          p_goal_id: seed.goalId,
          p_mode: mode,
          p_revision: impact.revision,
        },
      );

      expect(error).toBeNull();
      expect(data?.length).toBe(mode === 'goal_only' ? 0 : 1);

      const [goal, templateLine, budgetLine, transaction] = await Promise.all([
        db.admin.from('savings_goal').select('id').eq('id', seed.goalId),
        db.admin
          .from('template_line')
          .select('id, savings_goal_id')
          .eq('id', seed.templateLineId),
        db.admin
          .from('budget_line')
          .select('id, savings_goal_id')
          .eq('id', seed.budgetLineIds[0]),
        db.admin
          .from('transaction')
          .select('id, budget_line_id')
          .eq('id', seed.transactionId),
      ]);

      expect(goal.data).toHaveLength(0);
      expect(templateLine.data).toHaveLength(keepsTemplateLine ? 1 : 0);
      expect(budgetLine.data).toHaveLength(keepsBudgetLine ? 1 : 0);
      if (keepsTemplateLine) {
        expect(templateLine.data?.[0]?.savings_goal_id).toBe(expectedGoalLink);
      }
      if (keepsBudgetLine) {
        expect(budgetLine.data?.[0]?.savings_goal_id).toBe(expectedGoalLink);
      }
      expect(transaction.data).toHaveLength(keepsTransaction ? 1 : 0);
      if (keepsTransaction) {
        expect(transaction.data?.[0]?.budget_line_id).toBe(
          keepsBudgetLine ? seed.budgetLineIds[0] : null,
        );
      }
    },
  );

  it('PUL-319: the preview counts what each part of the deletion takes', async () => {
    const seed = await seedDeletionImpact();
    const withdrawal = await db.admin.from('transaction').insert({
      budget_id: seed.budgetIds[0],
      source_savings_goal_id: seed.goalId,
      source_savings_goal_name: 'Maison',
      name: 'Retrait',
      amount: 'enc:20',
      kind: 'income',
      transaction_date: '2090-01-06T00:00:00Z',
    });
    expect(withdrawal.error).toBeNull();

    const impact = await getDeletionImpact(seed);
    expect(impact.summary).toEqual({
      templateLineCount: 1,
      templateLineTotal: 100,
      budgetCount: 1,
      budgetLineCount: 1,
      budgetLineTotal: 100,
      transactionCount: 1,
      transactionTotal: 50,
      withdrawalCount: 1,
      withdrawalTotal: 20,
    });
  });

  // A mocked read cannot tell the account of a line from its counterpart: only
  // the database knows which foreign key the preview follows.
  it('PUL-319: flags a line by its own account, archived or not, never by its counterpart', async () => {
    const seed = await seedDeletionImpact();
    const separated = crypto.randomUUID();
    const archived = crypto.randomUUID();
    const inBudget = crypto.randomUUID();
    const categoryId = crypto.randomUUID();
    const category = await db.admin
      .from('asset_category')
      .insert({ id: categoryId, user_id: seed.user.id, name: 'Comptes' });
    expect(category.error).toBeNull();
    const accounts = await db.admin.from('asset').insert(
      [
        { id: separated, separated_from_budget: true, archived_at: null },
        {
          id: archived,
          separated_from_budget: true,
          archived_at: '2090-01-01T00:00:00Z',
        },
        { id: inBudget, separated_from_budget: false, archived_at: null },
      ].map((account) => ({
        ...account,
        user_id: seed.user.id,
        category_id: categoryId,
        name: 'Compte',
        currency: 'CHF',
        direction: 'own',
      })),
    );
    expect(accounts.error).toBeNull();
    const lines = await db.admin.from('budget_line').insert(
      [
        { name: 'séparé', account_id: separated, asset_id: null },
        { name: 'séparé archivé', account_id: archived, asset_id: null },
        { name: 'dans le budget', account_id: inBudget, asset_id: null },
        { name: 'contrepartie', account_id: null, asset_id: separated },
      ].map((line) => ({
        ...line,
        budget_id: seed.budgetIds[0],
        amount: 'enc:10',
        kind: 'saving' as const,
        recurrence: 'one_off' as const,
        savings_goal_id: seed.goalId,
      })),
    );
    expect(lines.error).toBeNull();

    const { budgets } = await getDeletionImpact(seed);

    expect(
      Object.fromEntries(
        budgets[0].lines.map(({ name, separated }) => [name, separated]),
      ),
    ).toEqual({
      séparé: true,
      'séparé archivé': true,
      'dans le budget': false,
      contrepartie: false,
      'Épargne 1': false,
    });
  });

  it('PUL-319: rejects a stale preview and rolls back every mutation', async () => {
    const seed = await seedDeletionImpact();
    const impact = await getDeletionImpact(seed);

    const changed = await db.admin
      .from('budget_line')
      .update({ name: 'Épargne modifiée' })
      .eq('id', seed.budgetLineIds[0]);
    expect(changed.error).toBeNull();

    const { error } = await seed.user.client.rpc(
      'apply_savings_goal_deletion',
      {
        p_goal_id: seed.goalId,
        p_mode: 'goal_forecasts_and_transactions',
        p_revision: impact.revision,
      },
    );

    expect(error?.message ?? '').toContain(
      'Savings goal deletion impact changed',
    );
    const [goal, lines, transactions] = await Promise.all([
      db.admin.from('savings_goal').select('id').eq('id', seed.goalId),
      db.admin
        .from('budget_line')
        .select('id, savings_goal_id')
        .in('id', seed.budgetLineIds),
      db.admin
        .from('transaction')
        .select('id, budget_line_id')
        .eq('id', seed.transactionId),
    ]);
    expect(goal.data).toHaveLength(1);
    expect(lines.data).toHaveLength(1);
    expect(lines.data?.[0]?.savings_goal_id).toBe(seed.goalId);
    expect(transactions.data).toHaveLength(1);
    expect(transactions.data?.[0]?.budget_line_id).toBe(seed.budgetLineIds[0]);
  });

  it('PUL-319: hides preview and mutation from another user', async () => {
    const seed = await seedDeletionImpact();
    const attacker = await db.user();
    const impact = await getDeletionImpact(seed);

    await expect(
      getDeletionImpact({ ...seed, user: attacker }),
    ).rejects.toMatchObject({ code: 'ERR_SAVINGS_GOAL_NOT_FOUND' });

    const deletion = await attacker.client.rpc('apply_savings_goal_deletion', {
      p_goal_id: seed.goalId,
      p_mode: 'goal_only',
      p_revision: impact.revision,
    });
    expect(deletion.error?.message ?? '').toContain(
      'Savings goal access denied',
    );
  });

  it('PUL-319: previews and removes all lines across 76 budgets', async () => {
    const seed = await seedDeletionImpact(76);
    const impact = await getDeletionImpact(seed);

    // The seed creates the months in order.
    expect(impact.budgets.map(({ budgetId }) => budgetId)).toEqual(
      seed.budgetIds,
    );
    const { data, error } = await seed.user.client.rpc(
      'apply_savings_goal_deletion',
      {
        p_goal_id: seed.goalId,
        p_mode: 'goal_and_forecasts',
        p_revision: impact.revision,
      },
    );

    expect(error).toBeNull();
    expect(data).toHaveLength(76);
    const remaining = await db.admin
      .from('budget_line')
      .select('id')
      .in('id', seed.budgetLineIds);
    expect(remaining.data).toHaveLength(0);
  });
});

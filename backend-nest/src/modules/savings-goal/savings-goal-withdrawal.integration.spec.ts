/**
 * Retirer d'un objectif d'épargne, sur le vrai Postgres local.
 *
 * La règle de solde vit dans `SavingsGoalWithdrawalPolicyService` et ses tests
 * unitaires ; ce que seule une vraie base prouve, c'est que la révision fait
 * son travail : les montants sont des chiffrés, donc PostgreSQL ne peut pas
 * recalculer un solde pour se défendre — il ne garantit que la contemporanéité
 * de celui que le backend a déchiffré. Deux créations vraiment simultanées ne
 * peuvent donc pas réussir toutes les deux, et c'est un fait de concurrence,
 * pas de mock.
 *
 * Y sont aussi vérifiés les allers-retours que les RPC atomiques rendent
 * indivisibles : créer → éditer → supprimer restitue exactement le stock, le
 * pointage n'y touche jamais, et la suppression de l'objectif laisse un lien
 * cassé toujours éditable.
 *
 * Le chiffrement est stubbé (`enc:N` → N) comme dans les suites voisines : le
 * round-trip crypto vit dans encryption.integration.spec.ts.
 *
 * Se saute proprement si Supabase local est injoignable (et lève seulement sur
 * le run d'intégration dédié, pour qu'il ne passe jamais à vide).
 */
import { beforeAll, expect, it } from 'bun:test';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import { randomUUID } from 'node:crypto';
import {
  describeWithDatabase,
  type DatabaseUser,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import { BusinessException } from '@common/exceptions/business.exception';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { CurrencyService } from '@modules/currency/currency.service';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { SupabaseTransactionRepository } from '@modules/transaction/infrastructure/persistence/supabase-transaction.repository';
import { CreateTransactionUseCase } from '@modules/transaction/application/create-transaction.use-case';
import { UpdateTransactionUseCase } from '@modules/transaction/application/update-transaction.use-case';
import { RemoveTransactionUseCase } from '@modules/transaction/application/remove-transaction.use-case';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { SupabaseSavingsGoalRepository } from './infrastructure/persistence/supabase-savings-goal.repository';
import { SavingsGoalWithdrawalPolicyService } from './application/savings-goal-withdrawal-policy.service';
import { GetSavingsGoalProgressUseCase } from './application/get-savings-goal-progress.use-case';
import { GetSavingsGoalWithdrawalsUseCase } from './application/get-savings-goal-withdrawals.use-case';
import { GetSavingsGoalWithdrawalOptionsUseCase } from './application/get-savings-goal-withdrawal-options.use-case';

const logger = createMockPinoLogger();

const recalcStub = doubleOf<RecalculateBudgetBalancesUseCase>({
  recalculate: async () => [],
});
const currencyStub = {
  overrideExchangeRate: async <T>(dto: T) => dto,
} as unknown as CurrencyService;
const userRepoStub = {
  findDefaultAccountId: async () => null,
} as unknown as SupabaseUserRepository;

const period = (() => {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
})();

describeWithDatabase('savings-goal withdrawals (local Supabase)', (db) => {
  const encryption = fakeEncryption();

  let userId = '';
  let budgetId = '';
  let suite: ReturnType<typeof buildSuite>;

  function buildSuite({ authUser, provider }: DatabaseUser) {
    const goalRepo = new SupabaseSavingsGoalRepository(provider, encryption);
    const txRepo = new SupabaseTransactionRepository(
      provider,
      encryption,
      logger,
    );
    const policy = new SavingsGoalWithdrawalPolicyService(goalRepo);

    return {
      authUser,
      goalRepo,
      txRepo,
      create: new CreateTransactionUseCase(
        txRepo,
        currencyStub,
        recalcStub,
        policy,
        userRepoStub,
        logger,
      ),
      update: new UpdateTransactionUseCase(
        txRepo,
        currencyStub,
        recalcStub,
        policy,
        userRepoStub,
        logger,
      ),
      remove: new RemoveTransactionUseCase(txRepo, recalcStub, logger),
      toggle: new ToggleTransactionCheckUseCase(txRepo, logger),
      progress: new GetSavingsGoalProgressUseCase(
        goalRepo,
        new SupabaseBudgetTemplateRepository(provider, encryption),
        logger,
      ),
      history: new GetSavingsGoalWithdrawalsUseCase(goalRepo),
      options: new GetSavingsGoalWithdrawalOptionsUseCase(goalRepo, logger),
    };
  }

  /** Un pot dont le stock initial est le seul apport : `confirmé = initial − retraits`. */
  async function seedGoal(
    name: string,
    initialAmount: number,
  ): Promise<string> {
    const goalId = randomUUID();
    await db.insert('savings_goal', {
      id: goalId,
      user_id: userId,
      name,
      target_amount: 'enc:50000',
      target_date: '2099-12-01',
      initial_amount: `enc:${initialAmount}`,
    });
    return goalId;
  }

  function withdraw(goalId: string, amount: number, name = 'Apport travaux') {
    return suite.create.execute(
      {
        budgetId,
        name,
        amount,
        kind: 'income',
        transactionDate: new Date().toISOString(),
        sourceSavingsGoalId: goalId,
      },
      suite.authUser,
    );
  }

  const confirmedOf = async (goalId: string): Promise<number> =>
    (await suite.progress.execute(goalId, suite.authUser)).computed.confirmed;

  beforeAll(async () => {
    const user = await db.user();
    userId = user.id;

    const templateId = randomUUID();
    budgetId = randomUUID();
    await db.insert('template', {
      id: templateId,
      user_id: userId,
      name: 'T',
      is_default: true,
    });
    await db.insert('monthly_budget', {
      id: budgetId,
      user_id: userId,
      template_id: templateId,
      month: period.month,
      year: period.year,
    });

    suite = buildSuite(user);
  });

  it('keeps the other goal available at and beyond the withdrawal page limit', async () => {
    const goalId = await seedGoal('Maison', 1001);
    const other = await seedGoal('Voyage', 500);
    const withdrawal = {
      budget_id: budgetId,
      source_savings_goal_id: goalId,
      source_savings_goal_name: 'Maison',
      name: 'Retrait',
      amount: 'enc:1',
      kind: 'income' as const,
      transaction_date: new Date().toISOString(),
    };
    await db.insert('transaction', Array(1000).fill(withdrawal));
    expect(await confirmedOf(goalId)).toBe(1);
    await withdraw(goalId, 1);
    expect(await confirmedOf(goalId)).toBe(0);
    const options = await suite.options.execute(suite.authUser);
    expect(options.find((item) => item.goalId === other)?.availableAmount).toBe(
      500,
    );
    expect(options.some((item) => item.goalId === goalId)).toBe(false);
    const impact = await suite.goalRepo.getDeletionImpact(goalId);
    expect(impact.summary.withdrawalTotal).toBe(1001);
  });

  it('takes the withdrawal out of the stock, and lists it in the history', async () => {
    const goalId = await seedGoal('Maison', 10_000);

    const income = await withdraw(goalId, 4_500);

    expect(income.sourceSavingsGoalId).toBe(goalId);
    // Le nom est un instantané serveur : le client ne l'envoie jamais.
    expect(income.sourceSavingsGoalName).toBe('Maison');
    const { computed } = await suite.progress.execute(goalId, suite.authUser);
    expect(computed.confirmed).toBe(5_500);
    // Une sortie de stock ne dit rien de la capacité mensuelle à remplir le pot.
    expect(computed.confirmedPace).toBe(0);

    const history = await suite.history.execute(goalId);
    expect(history.withdrawals).toEqual([
      {
        transactionId: income.id,
        budgetId,
        budgetLineId: null,
        name: 'Apport travaux',
        transactionDate: income.transactionDate,
        amount: 4_500,
        checkedAt: null,
      },
    ]);
    expect(history.planned).toEqual([]);
  });

  it('refuses one cent over the balance, and writes nothing', async () => {
    const goalId = await seedGoal('Limite', 1_000);

    await expect(withdraw(goalId, 1_000.01)).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE',
    });
    expect((await suite.history.execute(goalId)).withdrawals).toEqual([]);
    expect(await confirmedOf(goalId)).toBe(1_000);
  });

  it('lets the whole pot out, then stops offering it as a source', async () => {
    const goalId = await seedGoal('Vidé', 1_000);

    await withdraw(goalId, 1_000);

    expect(await confirmedOf(goalId)).toBe(0);
    const options = await suite.options.execute(suite.authUser);
    expect(options.map((option) => option.goalId)).not.toContain(goalId);
  });

  it('never lets two concurrent withdrawals both take the same money', async () => {
    const goalId = await seedGoal('Concurrence', 1_000);

    const results = await Promise.allSettled([
      withdraw(goalId, 600, 'Retrait A'),
      withdraw(goalId, 600, 'Retrait B'),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    expect(fulfilled).toHaveLength(1);
    // Le perdant repart avec une erreur métier, jamais un 500 de collision.
    const rejected = results.find((result) => result.status === 'rejected');
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
      BusinessException,
    );
    expect(await confirmedOf(goalId)).toBe(400);
    expect((await suite.history.execute(goalId)).withdrawals).toHaveLength(1);
  });

  it('gives back exactly what an edit lowers, then the rest on delete', async () => {
    const goalId = await seedGoal('Aller-retour', 10_000);
    const income = await withdraw(goalId, 4_500);

    await suite.update.execute(income.id, { amount: 3_500 }, suite.authUser);
    expect(await confirmedOf(goalId)).toBe(6_500);

    await suite.update.execute(income.id, { amount: 4_000 }, suite.authUser);
    expect(await confirmedOf(goalId)).toBe(6_000);

    await suite.remove.execute(income.id, suite.authUser);
    expect(await confirmedOf(goalId)).toBe(10_000);
    expect((await suite.history.execute(goalId)).withdrawals).toEqual([]);
  });

  it('gives the money back once when two deletions race, and refuses a balance read before them', async () => {
    const goalId = await seedGoal('Deux suppressions', 1_000);
    const income = await withdraw(goalId, 400);
    const { balanceRevision } = await suite.goalRepo.findLedger(goalId);

    await Promise.all([
      suite.remove.execute(income.id, suite.authUser),
      suite.remove.execute(income.id, suite.authUser),
    ]);

    expect(await confirmedOf(goalId)).toBe(1_000);
    await expect(
      suite.txRepo.insertWithdrawal(
        {
          budgetId,
          name: 'Solde périmé',
          amount: 600,
          kind: 'income',
          transactionDate: new Date().toISOString(),
          sourceSavingsGoalId: goalId,
        },
        balanceRevision,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_CONFLICT',
    });
  });

  it('answers the tags of the income it checks or edits', async () => {
    const goalId = await seedGoal('Étiquettes', 1_000);
    const income = await withdraw(goalId, 400);
    const tagId = randomUUID();
    await db.insert('tag', { id: tagId, user_id: userId, name: 'Toit' });
    const edit = (dto: Parameters<typeof suite.update.execute>[1]) =>
      suite.update.execute(income.id, dto, suite.authUser);

    expect((await edit({ tagIds: [tagId] })).tagIds).toEqual([tagId]);
    expect((await edit({ name: 'Toiture' })).tagIds).toEqual([tagId]);
    const checked = await suite.toggle.execute(income.id, suite.authUser);
    expect(checked.tagIds).toEqual([tagId]);
    expect((await edit({ tagIds: [] })).tagIds).toEqual([]);
  });

  it('leaves the stock alone when the income is checked or unchecked', async () => {
    const goalId = await seedGoal('Pointage', 1_000);
    const income = await withdraw(goalId, 400);

    const checked = await suite.toggle.execute(income.id, suite.authUser);
    expect(checked.checkedAt).not.toBeNull();
    expect(await confirmedOf(goalId)).toBe(600);

    await suite.toggle.execute(income.id, suite.authUser);
    expect(await confirmedOf(goalId)).toBe(600);
  });

  it('keeps the income readable and editable once the goal is gone', async () => {
    const goalId = await seedGoal('Supprimé', 1_000);
    const income = await withdraw(goalId, 400, 'Apport vacances');

    // `ON DELETE SET NULL` : la provenance survit à l'objectif sous forme de nom.
    await db.admin.from('savings_goal').delete().eq('id', goalId);

    const edited = await suite.update.execute(
      income.id,
      { amount: 450 },
      suite.authUser,
    );
    expect(edited.sourceSavingsGoalId).toBeNull();
    expect(edited.sourceSavingsGoalName).toBe('Supprimé');
    expect(edited.amount).toBe(450);
    expect(edited.kind).toBe('income');

    await expect(
      suite.update.execute(income.id, { kind: 'expense' }, suite.authUser),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
    });

    await suite.remove.execute(income.id, suite.authUser);
  });
});

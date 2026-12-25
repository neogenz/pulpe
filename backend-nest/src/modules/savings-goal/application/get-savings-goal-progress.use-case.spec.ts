import { describe, it, expect, mock } from 'bun:test';
import { GetSavingsGoalProgressUseCase } from './get-savings-goal-progress.use-case';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import {
  getBudgetPeriodForDate,
  periodIndex,
  type LinkedSavingLine,
  type SavingsPlanTimelineMonth,
} from 'pulpe-shared';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

const now = new Date();
const currentIndex = now.getFullYear() * 12 + now.getMonth() + 1;

function period(offset: number): { month: number; year: number } {
  const index = currentIndex + offset;
  const year = Math.floor((index - 1) / 12);
  return { month: index - year * 12, year };
}

const lineAt = (
  offset: number,
  checkedAt: string | null = null,
): LinkedSavingLine => ({
  id: `line-${offset}`,
  amount: 500,
  kind: 'saving',
  checkedAt,
  ...period(offset),
});

const checkedLine = lineAt(0, '2026-06-01T00:00:00Z');

const withdrawal = (amount: number) => ({
  transactionId: 'withdrawal-1',
  budgetId: 'budget-1',
  name: 'Apport travaux',
  transactionDate: '2026-07-15T10:00:00Z',
  amount,
  ...period(0),
});

const monthAt = (months: SavingsPlanTimelineMonth[], offset: number) =>
  months.find(
    (month) =>
      month.month === period(offset).month &&
      month.year === period(offset).year,
  );

function build() {
  const mockRepo = {
    findLedger: mock().mockResolvedValue(savingsGoalLedger()),
    findMaterializedPeriods: mock().mockResolvedValue([]),
  };
  const mockTemplateRepo = {
    findDefaultTemplateId: mock().mockResolvedValue(null),
  };
  const useCase = new GetSavingsGoalProgressUseCase(
    mockRepo as unknown as SupabaseSavingsGoalRepository,
    mockTemplateRepo as unknown as SupabaseBudgetTemplateRepository,
    createMockPinoLogger(),
  );
  const givenLedger = (overrides: Parameters<typeof savingsGoalLedger>[0]) =>
    mockRepo.findLedger.mockResolvedValue(savingsGoalLedger(overrides));
  return { mockRepo, mockTemplateRepo, useCase, givenLedger };
}

describe('GetSavingsGoalProgressUseCase', () => {
  it('computes the two layers from the decrypted linked contributions', async () => {
    const { mockRepo, useCase, givenLedger } = build();

    givenLedger({ lines: [checkedLine] });

    const { goal, computed } = await useCase.execute('goal-1', mockUser);

    expect(goal).toEqual(savingsGoalLedger().goal);
    expect(computed.plannedCumulative).toBe(500);
    expect(computed.confirmed).toBe(500); // ligne pointée → enveloppe
    expect(computed.linkedLineCount).toBe(1);
    expect(mockRepo.findLedger).toHaveBeenCalledWith('goal-1');
  });

  // PUL-329 — `SavingsGoalProgressInput.withdrawals` est optionnel : omettre le
  // branchement compile et rapporte silencieusement zéro retrait. Ce test tient
  // le fil entre la lecture du repository et la formule.
  it('subtracts linked withdrawals from confirmed without moving confirmedPace', async () => {
    const { useCase, givenLedger } = build();

    givenLedger({ lines: [checkedLine] });
    const { computed: withoutWithdrawal } = await useCase.execute(
      'goal-1',
      mockUser,
    );

    givenLedger({ lines: [checkedLine], withdrawals: [withdrawal(200)] });
    const { computed: withWithdrawal } = await useCase.execute(
      'goal-1',
      mockUser,
    );

    expect(withWithdrawal.confirmed).toBe(withoutWithdrawal.confirmed - 200);
    expect(withWithdrawal.confirmedPace).toBe(withoutWithdrawal.confirmedPace);
  });

  // Une sortie ANNONCÉE n'a encore rien retiré : elle abaisse la projection et
  // laisse le stock intact. C'est la distinction que la timeline doit porter
  // jusqu'aux deux clients.
  it('lowers only the projection for an announced withdrawal — PUL-329 v2', async () => {
    const { useCase, givenLedger } = build();

    givenLedger({ lines: [checkedLine] });
    const { computed: withoutPlan } = await useCase.execute('goal-1', mockUser);

    givenLedger({
      lines: [checkedLine],
      plannedWithdrawals: [
        {
          id: 'plan-1',
          budgetId: 'budget-1',
          name: 'Apport travaux',
          amount: 200,
          ...period(0),
        },
      ],
    });
    const { computed: withPlan, months } = await useCase.execute(
      'goal-1',
      mockUser,
    );

    expect(withPlan.confirmed).toBe(withoutPlan.confirmed);
    expect(withPlan.projected).toBe(withoutPlan.projected! - 200);
    expect(monthAt(months, 0)).toMatchObject({
      plannedWithdrawalAmount: 200,
      remainingPlannedWithdrawalAmount: 200,
    });
  });

  it('reloads a plan-only withdrawal into the trajectory without changing confirmed', async () => {
    const { useCase, givenLedger } = build();

    const { computed: withoutPlan } = await useCase.execute('goal-1', mockUser);

    givenLedger({
      planWithdrawals: [
        { id: 'plan-only-1', amount: 4_500, ...period(0), origin: 'plan' },
      ],
    });
    const { computed: withPlan, months } = await useCase.execute(
      'goal-1',
      mockUser,
    );

    expect(withPlan.confirmed).toBe(withoutPlan.confirmed);
    expect(withPlan.projected).toBe(withoutPlan.projected! - 4_500);
    expect(monthAt(months, 0)).toMatchObject({
      plannedWithdrawalAmount: 4_500,
      planOnlyWithdrawalAmount: 4_500,
      remainingPlannedWithdrawalAmount: 4_500,
    });
  });

  it('lifts confirmed by initialAmount (stock) without moving confirmedPace (flux) — PUL-293', async () => {
    const { useCase, givenLedger } = build();

    givenLedger({ lines: [checkedLine] });
    const { computed: withoutInitial } = await useCase.execute(
      'goal-1',
      mockUser,
    );

    givenLedger({ goal: { initialAmount: 5000 }, lines: [checkedLine] });
    const { computed: withInitial } = await useCase.execute('goal-1', mockUser);

    expect(withInitial.confirmed).toBe(withoutInitial.confirmed + 5000);
    expect(withInitial.confirmedPace).toBe(withoutInitial.confirmedPace);
    expect(withInitial.initialAmount).toBe(5000);
    expect(withoutInitial.initialAmount).toBe(0);
  });

  it('is payDay-aware: forwards the user payDayOfMonth to the formulas', async () => {
    const { useCase, givenLedger } = build();

    // Ancrage attendu recalculé via le même helper payDay-aware que la prod —
    // déterministe quel que soit le jour où la suite tourne.
    const payDay = 25;
    const created = new Date(now.getFullYear(), now.getMonth() - 3, 28);
    givenLedger({ goal: { createdAt: created.toISOString() } });

    const { computed } = await useCase.execute('goal-1', {
      ...mockUser,
      payDayOfMonth: payDay,
    });

    const expectedElapsed = Math.max(
      1,
      periodIndex(getBudgetPeriodForDate(now, payDay)) -
        periodIndex(getBudgetPeriodForDate(created, payDay)) +
        1,
    );
    expect(computed.monthsElapsed).toBe(expectedElapsed);
  });

  // Use case métier (PUL-12): une prévision Épargne existante est rattachée à
  // l'objectif via son modèle puis propagée sur TOUS les budgets — le suivi
  // doit se calculer sans erreur: seuls les mois ≤ courant comptent dans le
  // prévu cumulé, rien n'est confirmé tant que rien n'est pointé.
  it('computes progress for a goal linked through template propagation (many future months, no transactions)', async () => {
    const { useCase, givenLedger } = build();

    givenLedger({
      lines: Array.from({ length: 37 }, (_, offset) => lineAt(offset)),
    });

    const { computed } = await useCase.execute('goal-1', mockUser);

    expect(computed.linkedLineCount).toBe(37);
    // Seul le mois courant est écoulé — les 36 lignes futures n'entrent pas.
    expect(computed.plannedCumulative).toBe(500);
    expect(computed.confirmed).toBe(0);
    expect(computed.achievementPercent).toBe(0);
  });

  it('propagates NOT_FOUND from the repository (missing or foreign goal)', async () => {
    const { mockRepo, useCase } = build();

    const error = new Error('SAVINGS_GOAL_NOT_FOUND');
    mockRepo.findLedger.mockRejectedValueOnce(error);

    await expect(useCase.execute('missing', mockUser)).rejects.toThrow(error);
  });

  it('returns only applicable metrics for an objective without target or deadline', async () => {
    const { useCase, givenLedger } = build();

    givenLedger({ goal: { targetAmount: null, targetDate: null } });

    const { computed } = await useCase.execute('goal-1', mockUser);

    expect(computed.achievementPercent).toBeNull();
    expect(computed.monthsRemaining).toBeNull();
    expect(computed.required).toBeNull();
    expect(computed.projected).toBeNull();
    expect(computed.paceStatus).toBeNull();
    expect(computed.suggestCompletion).toBeNull();
  });

  it('does not mark timeline gaps as provisionable without a deadline', async () => {
    const { mockTemplateRepo, useCase, givenLedger } = build();

    givenLedger({
      goal: {
        targetAmount: null,
        targetDate: null,
        createdAt: now.toISOString(),
      },
      lines: [lineAt(2)],
    });
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue('template-1');

    const { months } = await useCase.execute('goal-1', mockUser);

    expect(monthAt(months, 1)?.isProvisionable).toBe(false);
  });

  const datedInTwoMonths = {
    createdAt: now.toISOString(),
    targetDate: `${period(2).year}-${String(period(2).month).padStart(2, '0')}-15`,
  };

  it('marks missing linked savings as provisionable in existing or creatable budgets', async () => {
    const { mockRepo, mockTemplateRepo, useCase, givenLedger } = build();

    givenLedger({ goal: datedInTwoMonths, lines: [lineAt(0)] });
    mockRepo.findMaterializedPeriods.mockResolvedValue([period(0), period(1)]);
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue('template-1');

    const { months } = await useCase.execute('goal-1', mockUser);

    expect(monthAt(months, 1)?.isProvisionable).toBe(true);
    expect(monthAt(months, 2)?.isProvisionable).toBe(true);
  });

  it('needs only a default template to make a missing month provisionable', async () => {
    const { mockRepo, mockTemplateRepo, useCase, givenLedger } = build();

    givenLedger({ goal: datedInTwoMonths, lines: [lineAt(0)] });
    mockRepo.findMaterializedPeriods.mockResolvedValue([period(0)]);
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue(null);

    const withoutTemplate = await useCase.execute('goal-1', mockUser);
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue('template-1');
    const withTemplate = await useCase.execute('goal-1', mockUser);

    expect(monthAt(withoutTemplate.months, 2)?.isProvisionable).toBe(false);
    expect(monthAt(withTemplate.months, 2)?.isProvisionable).toBe(true);
  });
});

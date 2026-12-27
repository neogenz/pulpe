import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
} from './budget-period.js';

/**
 * Les périodes (au sens `periodIndex`, payDay-aware) qui bornent un objectif.
 * Côté Swift, seul `SavingsPlanCalculator.suggestedMonthlyContribution` calcule
 * ces bornes ; le reste vient de la timeline envoyée par le serveur.
 */
export function savingsGoalPeriods(
  goal: {
    createdAt: string;
    startDate?: string | null;
    targetDate?: string | null;
  },
  payDayOfMonth: number | null | undefined,
  now: Date = new Date(),
): {
  created: number;
  current: number;
  /** Début explicite, sinon période de création. */
  start: number;
  /** Première période encore à alimenter : la plus tardive des trois. */
  first: number;
  /** Période d'échéance, incluse ; `null` sans échéance. */
  target: number | null;
} {
  const indexOf = (date: Date): number =>
    periodIndex(getBudgetPeriodForDate(date, payDayOfMonth));
  const created = indexOf(new Date(goal.createdAt));
  const current = indexOf(now);
  const start =
    goal.startDate == null
      ? created
      : indexOf(parseIsoDateLocal(goal.startDate));
  return {
    created,
    current,
    start,
    first: Math.max(current, created, start),
    target:
      goal.targetDate == null
        ? null
        : indexOf(parseIsoDateLocal(goal.targetDate)),
  };
}

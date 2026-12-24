import {
  BUDGET_MAX_YEAR,
  BUDGET_MIN_YEAR,
  MAX_GENERATE_COUNT,
  periodFromIndex,
  periodIndex,
  type BudgetPeriod,
} from 'pulpe-shared';

/** First and last month to create, each as its first day. */
export interface PlanRange {
  startPeriod: Date;
  endPeriod: Date;
}

const toDate = ({ month, year }: BudgetPeriod): Date =>
  new Date(year, month - 1, 1);

const toPeriod = (date: Date): BudgetPeriod => ({
  month: date.getMonth() + 1,
  year: date.getFullYear(),
});

export const planBudgetCount = ({ startPeriod, endPeriod }: PlanRange) =>
  periodIndex(toPeriod(endPeriod)) - periodIndex(toPeriod(startPeriod)) + 1;

export function defaultPlanRange(current: BudgetPeriod): PlanRange {
  return {
    startPeriod: toDate(current),
    endPeriod: toDate(periodFromIndex(periodIndex(current) + 11)),
  };
}

/** Why the range cannot be planned, as a translation key. */
export function planRangeErrorKey(range: PlanRange): string | null {
  const count = planBudgetCount(range);
  if (count < 1) return 'budget.planEndBeforeStart';
  if (count > MAX_GENERATE_COUNT) return 'budget.planRangeTooLong';
  return range.startPeriod.getFullYear() < BUDGET_MIN_YEAR ||
    range.endPeriod.getFullYear() > BUDGET_MAX_YEAR
    ? 'budget.planInvalidPeriod'
    : null;
}

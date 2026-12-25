import type { BudgetPeriod } from "pulpe-shared";
import { compareBudgetPeriods, getBudgetPeriodForDate } from "pulpe-shared";

/**
 * Whether « Couvrir avec mon épargne » belongs under the month's gauge.
 *
 * A withdrawal already in place does not hide it: a month can dip back into
 * deficit after a first one, and hiding the offer then would leave the user
 * with a month to cover and no visible way out.
 */
export function shouldOfferWithdrawal(input: {
  available: number;
  viewedPeriod: BudgetPeriod;
  payDayOfMonth: number | null;
}): boolean {
  const isCurrentOrFuture =
    compareBudgetPeriods(
      input.viewedPeriod,
      getBudgetPeriodForDate(new Date(), input.payDayOfMonth),
    ) >= 0;

  return input.available < 0 && isCurrentOrFuture;
}

/** The month that repays a withdrawal taken on `period` — always the next one. */
export function repaymentPeriod(period: BudgetPeriod): BudgetPeriod {
  return period.month === 12
    ? { year: period.year + 1, month: 1 }
    : { year: period.year, month: period.month + 1 };
}

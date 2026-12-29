import {
  type BudgetPeriod,
  type BudgetSparse,
  periodIndex,
} from "pulpe-shared";

import { PLANNING_HORIZON_MONTHS } from "./available-months";

/**
 * Infinite pages can overlap when a write lands between two offset requests.
 * Keep the first occurrence so the already visible month stays stable while
 * the newly loaded history is appended.
 */
export function uniqueBudgets(pages: BudgetSparse[][]): BudgetSparse[] {
  const seen = new Set<string>();
  return pages.flat().filter((budget) => {
    if (seen.has(budget.id)) return false;
    seen.add(budget.id);
    return true;
  });
}

/** Where a budget sits relative to the month being lived in. */
export type BudgetTiming = "past" | "current" | "future";

/**
 * Which of the three a month is: the current one is being acted on, a future
 * one is a plan, a past one is a record.
 */
export function budgetTiming(
  budget: Pick<BudgetSparse, "month" | "year">,
  current: BudgetPeriod,
): BudgetTiming {
  const year = budget.year ?? current.year;
  const month = budget.month ?? current.month;
  if (year === current.year && month === current.month) return "current";
  return year < current.year || (year === current.year && month < current.month)
    ? "past"
    : "future";
}

/** Oldest first, across years: the month pager runs left to right like a calendar. */
export function budgetsInPeriodOrder(budgets: BudgetSparse[]): BudgetSparse[] {
  return budgets
    .filter((budget) => budget.month !== undefined && budget.year !== undefined)
    .sort(
      (a, b) =>
        (a.year ?? 0) - (b.year ?? 0) || (a.month ?? 0) - (b.month ?? 0),
    );
}

const MONTHS_PER_YEAR = 12;

/** Every year with at least one budget, oldest first — the year picker's chips. */
export function budgetYears(budgets: BudgetSparse[]): number[] {
  const years = new Set<number>();
  for (const budget of budgets) {
    if (budget.year !== undefined && budget.month !== undefined) {
      years.add(budget.year);
    }
  }
  return [...years].sort((left, right) => left - right);
}

/**
 * The year a list opens on: the one being lived in when it has a budget, the
 * latest one otherwise — `BudgetListView.swift` makes the same choice, so a
 * user who planned only next year does not land on an empty one.
 */
export function initialBudgetYear(
  years: number[],
  current: BudgetPeriod,
): number {
  if (years.includes(current.year)) return current.year;
  return years.at(-1) ?? current.year;
}

/** One year's months, January first, like a calendar. */
export function budgetsOfYear(
  budgets: BudgetSparse[],
  year: number,
): BudgetSparse[] {
  return budgets
    .filter((budget) => budget.year === year && budget.month !== undefined)
    .sort((left, right) => (left.month ?? 0) - (right.month ?? 0));
}

export type YearCellState = "closed" | "current" | "ahead" | "none";

export interface YearCell {
  month: number;
  /** Null for a month with no budget. */
  budget: BudgetSparse | null;
  state: YearCellState;
  /** A month with no budget the creation form offers: today or later, within its horizon. */
  canCreate: boolean;
}

/**
 * The twelve months of a year as the grid draws them, January first: each one
 * closed, in progress, ahead, or without a budget.
 */
export function yearCells(
  yearBudgets: BudgetSparse[],
  year: number,
  current: BudgetPeriod,
): YearCell[] {
  return Array.from({ length: MONTHS_PER_YEAR }, (_, index) => {
    const month = index + 1;
    const budget = yearBudgets.find((row) => row.month === month) ?? null;
    if (budget === null) {
      const monthsAhead = periodIndex({ month, year }) - periodIndex(current);
      return {
        month,
        budget,
        state: "none",
        canCreate: monthsAhead >= 0 && monthsAhead < PLANNING_HORIZON_MONTHS,
      };
    }
    const timing = budgetTiming(budget, current);
    return {
      month,
      budget,
      state:
        timing === "past"
          ? "closed"
          : timing === "current"
            ? "current"
            : "ahead",
      canCreate: false,
    };
  });
}

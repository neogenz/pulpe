import type { BudgetSparse } from "pulpe-shared";

import {
  budgetsInPeriodOrder,
  budgetsOfYear,
  budgetYears,
  initialBudgetYear,
  yearCells,
} from "./budget-list-selectors";

function budget(month: number, year: number): BudgetSparse {
  return { id: `budget-${year}-${month}`, month, year };
}

describe("budgetsInPeriodOrder", () => {
  it("runs oldest first, across years", () => {
    const ordered = budgetsInPeriodOrder([
      budget(1, 2027),
      budget(11, 2026),
      budget(2, 2026),
    ]);

    expect(ordered.map((row) => row.id)).toEqual([
      "budget-2026-2",
      "budget-2026-11",
      "budget-2027-1",
    ]);
  });

  it("drops a budget that names no period", () => {
    expect(
      budgetsInPeriodOrder([{ id: "orphan" }, budget(8, 2026)]).map(
        (row) => row.id,
      ),
    ).toEqual(["budget-2026-8"]);
  });
});

describe("the year view", () => {
  const current = { year: 2026, month: 10 };
  const yearBudget = (
    year: number,
    month: number,
    remaining = 0,
  ): BudgetSparse => ({ id: `${year}-${month}`, year, month, remaining });

  it("lists every budgeted year once, oldest first", () => {
    expect(
      budgetYears([
        yearBudget(2027, 1),
        yearBudget(2026, 10),
        yearBudget(2026, 3),
      ]),
    ).toEqual([2026, 2027]);
  });

  it("opens on the year being lived in, or the latest one planned", () => {
    expect(initialBudgetYear([2025, 2026, 2027], current)).toBe(2026);
    expect(initialBudgetYear([2027, 2028], current)).toBe(2028);
    expect(initialBudgetYear([], current)).toBe(2026);
  });

  it("reads a year January first", () => {
    const year = budgetsOfYear(
      [
        yearBudget(2026, 11, 300),
        yearBudget(2025, 12),
        yearBudget(2026, 2, 100),
      ],
      2026,
    );

    expect(year.map((row) => row.month)).toEqual([2, 11]);
  });

  it("draws the twelve months, each closed, in progress, ahead or empty", () => {
    const cells = yearCells(
      [yearBudget(2026, 2, 180), yearBudget(2026, 10), yearBudget(2026, 11)],
      2026,
      current,
    );

    expect(cells).toHaveLength(12);
    expect(cells.map((cell) => cell.state)).toEqual([
      "none",
      "closed",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "none",
      "current",
      "ahead",
      "none",
    ]);
    expect(cells[1].budget?.remaining).toBe(180);
  });

  it("stops offering months where the creation form's horizon ends", () => {
    // October 2026 is the first of the 36 months, September 2029 the last.
    const cells = yearCells([], 2029, current);

    expect(cells.filter((cell) => cell.canCreate).map((c) => c.month)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it("lets only an empty month from today on open the creation form", () => {
    const cells = yearCells([yearBudget(2026, 10)], 2026, current);

    expect(cells.filter((cell) => cell.canCreate).map((c) => c.month)).toEqual([
      11, 12,
    ]);
    expect(yearCells([], 2025, current).some((cell) => cell.canCreate)).toBe(
      false,
    );
    expect(yearCells([], 2027, current).every((cell) => cell.canCreate)).toBe(
      true,
    );
  });
});

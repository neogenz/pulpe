import {
  type Budget,
  type BudgetLine,
  type Transaction,
  trendBalance,
} from "pulpe-shared";

import type { BudgetDetails } from "@/features/budgets/budget-api";

import {
  buildCurrentMonthViewModel,
  selectBudgetIdForPeriod,
  withRolloverLine,
} from "./current-month-view-model";

const BUDGET_ID = "budget-august";
const AUGUST_11 = new Date(2026, 7, 11);

function budget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: BUDGET_ID,
    month: 8,
    year: 2026,
    description: "Août 2026",
    templateId: "template-1",
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

function line(overrides: Partial<BudgetLine> = {}): BudgetLine {
  return {
    id: "line-1",
    budgetId: BUDGET_ID,
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: "Loyer",
    amount: 1200,
    kind: "expense",
    recurrence: "fixed",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "tx-1",
    budgetId: BUDGET_ID,
    budgetLineId: null,
    name: "Courses",
    amount: 60,
    kind: "expense",
    transactionDate: "2026-08-10T00:00:00.000Z",
    createdAt: "2026-08-10T00:00:00.000Z",
    updatedAt: "2026-08-10T00:00:00.000Z",
    checkedAt: null,
    ...overrides,
  };
}

function viewModelOf(
  budgetLines: BudgetLine[],
  transactions: Transaction[] = [],
  overrides: Partial<Budget> = {},
  payDayOfMonth: number | null = null,
  history: BudgetDetails["history"] = null,
) {
  return buildCurrentMonthViewModel(
    {
      budget: budget(overrides),
      budgetLines,
      transactions,
      history,
      separatedAccounts: [],
    },
    { now: AUGUST_11, payDayOfMonth },
  );
}

describe("selectBudgetIdForPeriod", () => {
  it("finds the budget covering the period", () => {
    const budgets = [
      { id: "september", month: 9, year: 2026 },
      { id: "august", month: 8, year: 2026 },
      { id: "august-last-year", month: 8, year: 2025 },
    ];

    expect(selectBudgetIdForPeriod(budgets, { month: 8, year: 2026 })).toBe(
      "august",
    );
  });

  it("reports no budget rather than falling back on a neighbour", () => {
    expect(
      selectBudgetIdForPeriod([{ id: "august", month: 8, year: 2026 }], {
        month: 9,
        year: 2026,
      }),
    ).toBeNull();
  });
});

describe("withRolloverLine", () => {
  it("shows a negative carry-over as an expense envelope", () => {
    const lines = withRolloverLine(budget({ rollover: -80 }), []);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ kind: "expense", amount: 80 });
  });

  it("adds nothing when there is no carry-over", () => {
    const base = [line()];

    expect(withRolloverLine(budget({ rollover: 0 }), base)).toBe(base);
  });
});

describe("metrics", () => {
  it("adds the carry-over to what is available and leaves it out of the lines", () => {
    const model = viewModelOf(
      [
        line({ id: "salary", kind: "income", amount: 5000 }),
        line({ id: "rent", amount: 1200 }),
      ],
      [transaction({ amount: 300 })],
      { rollover: 200 },
    );

    expect(model.metrics.available).toBe(5200);
    expect(model.metrics.totalExpenses).toBe(1500);
    expect(model.metrics.remaining).toBe(3700);
    // The plan alone: the 300 spent leaves it where it was set.
    expect(model.plannedRemaining).toBe(4000);
  });
});

describe("period", () => {
  it("counts today as a day left", () => {
    const model = viewModelOf([
      line({ id: "salary", kind: "income", amount: 2100 }),
    ]);

    expect(model.periodProgress).toEqual({ day: 11, totalDays: 31 });
  });

  it("follows the pay day instead of the calendar month", () => {
    const model = viewModelOf(
      [line({ id: "salary", kind: "income", amount: 1000 })],
      [],
      {},
      27,
    );

    expect(model.periodProgress).toEqual({ day: 16, totalDays: 31 });
  });
});

describe("drift", () => {
  it("lists the envelopes spent past their plan, worst first", () => {
    const model = viewModelOf(
      [
        line({ id: "groceries", name: "Courses", amount: 400 }),
        line({ id: "leisure", name: "Loisirs", amount: 100 }),
        line({ id: "rent", name: "Loyer", amount: 1200 }),
      ],
      [
        transaction({ id: "t1", budgetLineId: "groceries", amount: 450 }),
        transaction({ id: "t2", budgetLineId: "leisure", amount: 300 }),
        transaction({ id: "t3", budgetLineId: "rent", amount: 1200 }),
      ],
    );

    expect(model.driftLines.map((drift) => drift.line.id)).toEqual([
      "leisure",
      "groceries",
    ]);
  });

  // Dividing by a plan of zero reports 0 %, so the percentage cannot be the test.
  it("counts an envelope with no plan that was spent on anyway", () => {
    const model = viewModelOf(
      [line({ id: "extras", amount: 0 })],
      [transaction({ budgetLineId: "extras", amount: 90 })],
    );

    expect(model.driftLines).toHaveLength(1);
  });

  it("leaves the carry-over line out of the drift", () => {
    const model = viewModelOf([
      line({ id: "rollover-x", amount: 0, isRollover: true }),
    ]);

    expect(model.driftLines).toHaveLength(0);
  });
});

describe("unchecked", () => {
  it.each([
    [11, ["tx-tx-1", "bl-rent", "bl-unknown", "bl-salary"]],
    [27, ["tx-tx-1", "bl-rent", "bl-salary", "bl-unknown"]],
  ])("learns which forecasts to offer on period day %i", (day, expected) => {
    const details = {
      budget: budget(),
      transactions: [transaction()],
      history: null,
      separatedAccounts: [],
      budgetLines: [
        line({ id: "salary", kind: "income" }),
        line({ id: "unknown", kind: "saving" }),
        line({ id: "rent" }),
      ],
      checkingDays: { rent: 5, salary: 25 },
    };
    const context = { now: new Date(2026, 7, day) };
    const model = buildCurrentMonthViewModel(details, context);
    expect(model.uncheckedItems.map((i) => i.id)).toEqual(expected);
    details.budgetLines[2].checkedAt = "2026-08-11T12:00:00Z";
    expect(
      buildCurrentMonthViewModel(details, context).uncheckedItems.map(
        (i) => i.id,
      ),
    ).toEqual(expected.filter((id) => id !== "bl-rent"));
    details.budgetLines[2].checkedAt = null;
    expect(
      buildCurrentMonthViewModel(details, context).uncheckedItems.map(
        (i) => i.id,
      ),
    ).toEqual(expected);
  });

  it("keeps subtitle data semantic until presentation", () => {
    const model = viewModelOf([line()], [transaction()]);

    expect(model.uncheckedItems.map((item) => item.subtitle)).toEqual([
      { kind: "date", value: "2026-08-10T00:00:00.000Z" },
      { kind: "recurrence", value: "fixed" },
    ]);
  });

  it("puts what was spent ahead of what was planned", () => {
    const model = viewModelOf(
      [line({ id: "rent", name: "Loyer" })],
      [
        transaction({
          id: "allocated",
          name: "Loyer août",
          budgetLineId: "rent",
        }),
        transaction({ id: "free", name: "Café" }),
      ],
    );

    expect(model.uncheckedItems.map((item) => item.name)).toEqual([
      "Café",
      "Loyer août",
      "Loyer",
    ]);
  });

  it("keeps counting past the five it shows", () => {
    const lines = Array.from({ length: 8 }, (_, index) =>
      line({ id: `line-${index}`, name: `Prévision ${index}` }),
    );

    const model = viewModelOf(lines);

    expect(model.uncheckedItems).toHaveLength(5);
    expect(model.uncheckedCount).toBe(8);
  });

  it("tells movements from forecasts in the count, and names the envelope", () => {
    const model = viewModelOf(
      [line({ id: "line-1", name: "Courses" })],
      [transaction({ id: "tx-1", budgetLineId: "line-1" })],
    );

    expect(model.uncheckedCount).toBe(2);
    expect(model.uncheckedMovementCount).toBe(1);
    expect(model.uncheckedItems[0].envelopeName).toBe("Courses");
  });

  it("never asks the user to point the carry-over", () => {
    const model = viewModelOf([
      line({ id: "rollover-x", isRollover: true, amount: 200 }),
    ]);

    expect(model.uncheckedCount).toBe(0);
    expect(model.uncheckedItems).toHaveLength(0);
  });

  it("never asks the user to point a planned savings withdrawal", () => {
    const model = viewModelOf([
      line({
        id: "withdrawal",
        kind: "income",
        recurrence: "one_off",
        sourceSavingsGoalId: "goal-1",
      }),
    ]);

    expect(model.uncheckedCount).toBe(0);
    expect(model.uncheckedItems).toHaveLength(0);
  });

  it("carries the envelope state on an allocated transaction", () => {
    const model = viewModelOf(
      [line({ id: "groceries", amount: 400 })],
      [transaction({ budgetLineId: "groceries", amount: 250 })],
    );

    expect(model.uncheckedItems[0]?.consumption).toEqual({
      allocated: 250,
      available: 150,
      percentage: 62.5,
    });
  });
});

describe("trajectory", () => {
  // The full arithmetic is asserted in `shared/src/calculators/`; what matters
  // here is that the chart and the hero read the same number.
  it("lands on the figure the hero prints", () => {
    const model = viewModelOf(
      [
        line({ id: "salary", kind: "income", amount: 5000 }),
        line({ id: "food", amount: 500 }),
      ],
      [
        transaction({
          budgetLineId: "food",
          amount: 800,
          transactionDate: "2026-08-05T12:00:00.000Z",
        }),
      ],
    );

    expect(model.trajectory?.estimatedBalance).toBe(model.metrics.remaining);
  });

  describe("trend", () => {
    // Day 11 with 800 spent against a 500 envelope: off the plan, so the
    // history-less trend and the history one differ.
    const lines = [
      line({ id: "salary", kind: "income", amount: 5000 }),
      line({ id: "food", amount: 500 }),
    ];
    const spent = [
      transaction({
        budgetLineId: "food",
        amount: 800,
        transactionDate: "2026-08-05T12:00:00.000Z",
      }),
    ];
    const history: NonNullable<BudgetDetails["history"]> = {
      usualOutflowDrift: 0.4,
      closedMonths: 6,
      priorStrength: 10,
      driftMad: 400,
      driftProfile: [0.25, 0.25, 0.25, 0.25],
    };

    it("reads the drift history the server sends", () => {
      const model = viewModelOf(lines, spent, {}, null, history);
      const { trend: _trend, ...trajectory } = model.trajectory!;

      expect(model.trajectory?.trend).toBe(
        trendBalance(trajectory, 7, history),
      );
      expect(model.trajectory?.trend).not.toBe(trendBalance(trajectory, 7));
    });

    it("falls back on the plan as prior without a history", () => {
      const model = viewModelOf(lines, spent);
      const { trend: _trend, ...trajectory } = model.trajectory!;

      expect(model.trajectory?.trend).toBe(trendBalance(trajectory, 7));
    });
  });
});

describe("savings", () => {
  it("reports the month complete once every planned transfer is pointed", () => {
    const model = viewModelOf([
      line({
        id: "savings",
        kind: "saving",
        amount: 500,
        checkedAt: "2026-08-05T00:00:00.000Z",
      }),
    ]);

    expect(model.savings.isComplete).toBe(true);
  });

  it("stays incomplete while a transfer is still to be pointed", () => {
    const model = viewModelOf([
      line({
        id: "savings-a",
        kind: "saving",
        amount: 300,
        checkedAt: "2026-08-05T00:00:00.000Z",
      }),
      line({ id: "savings-b", kind: "saving", amount: 200 }),
    ]);

    expect(model.savings.isComplete).toBe(false);
  });

  it("says there is nothing to save rather than reporting a complete month", () => {
    const model = viewModelOf([line({ id: "rent", amount: 1200 })]);

    expect(model.savings.isComplete).toBe(false);
  });
});

/** Put aside straight from the « + », with no prévision behind it. */
const freeSaving = (overrides: Partial<Transaction> = {}) =>
  transaction({
    id: "free-saving",
    kind: "saving",
    amount: 200,
    checkedAt: "2026-08-10T00:00:00.000Z",
    ...overrides,
  });

describe("a saving without a prévision", () => {
  const planned = line({
    id: "savings",
    kind: "saving",
    amount: 300,
    checkedAt: "2026-08-05T00:00:00.000Z",
  });

  it("counts as put aside once pointed, never as spent", () => {
    const { realized } = viewModelOf([planned], [freeSaving()]);

    expect(realized.realizedExpenses).toBe(500);
    expect(realized.realizedSavings).toBe(500);
    expect(realized.realizedSpending).toBe(0);
  });

  it("waits to be pointed, and an attached one is not counted twice", () => {
    const { realized } = viewModelOf(
      [planned],
      [
        freeSaving({ id: "unpointed", checkedAt: null }),
        freeSaving({ id: "attached", budgetLineId: "savings" }),
      ],
    );

    expect(realized.realizedSavings).toBe(300);
  });

  it("never stands in for a planned transfer still to make", () => {
    const waiting = { ...planned, checkedAt: null };

    expect(
      viewModelOf([waiting], [freeSaving({ amount: 300 })]).savings,
    ).toEqual({ totalRealized: 300, isComplete: false });
  });

  it("never makes up for the transfer another goal still waits for", () => {
    const retirement = line({
      id: "retirement",
      kind: "saving",
      amount: 200,
      checkedAt: null,
    });
    const more = freeSaving({ budgetLineId: "savings", amount: 500 });

    expect(viewModelOf([planned, retirement], [more]).savings).toEqual({
      totalRealized: 500,
      isComplete: false,
    });
  });

  it("counts a transfer made in two goes as made, to the cent", () => {
    const waiting = { ...planned, amount: 178.3, checkedAt: null };
    const goes = [128.2, 50.1].map((amount, index) =>
      freeSaving({ id: `go-${index}`, budgetLineId: "savings", amount }),
    );

    expect(viewModelOf([waiting], goes).savings.isComplete).toBe(true);
  });

  it("adds to what the month put aside", () => {
    expect(viewModelOf([planned], [freeSaving()]).savings).toEqual({
      totalRealized: 500,
      isComplete: true,
    });
  });
});

describe("realized", () => {
  it("carries the report in the balance, never in what was pointed", () => {
    const model = viewModelOf(
      [
        line({
          id: "salary",
          kind: "income",
          amount: 5000,
          checkedAt: "2026-08-01T00:00:00.000Z",
        }),
      ],
      [],
      { rollover: 500 },
    );

    // Same balance as iOS, and "Pointé" shows the salary alone: the carry-over
    // is not income that landed this month.
    expect(model.realized.realizedIncome).toBe(5000);
    expect(model.realized.realizedBalance).toBe(5500);
  });

  it("counts a pointed income once when its line and its movement are both pointed", () => {
    const checkedAt = "2026-08-01T00:00:00.000Z";
    const model = viewModelOf(
      [line({ id: "salary", kind: "income", amount: 5000, checkedAt })],
      [
        transaction({
          budgetLineId: "salary",
          kind: "income",
          amount: 5000,
          checkedAt,
        }),
      ],
    );

    expect(model.realized.realizedBalance).toBe(5000);
  });

  it("keeps savings transfers out of what was spent", () => {
    const model = viewModelOf([
      line({
        id: "rent",
        amount: 1200,
        checkedAt: "2026-08-05T00:00:00.000Z",
      }),
      line({
        id: "savings",
        kind: "saving",
        amount: 300,
        checkedAt: "2026-08-05T00:00:00.000Z",
      }),
    ]);

    expect(model.realized.realizedExpenses).toBe(1500);
    expect(model.realized.realizedSpending).toBe(1200);
    expect(model.realized.realizedSavings).toBe(300);
  });

  it("tallies the pointing over everything the lists show", () => {
    const model = viewModelOf(
      [line({ id: "rent", checkedAt: "2026-08-05T00:00:00.000Z" })],
      [transaction()],
      { rollover: 500 },
    );

    // Rent, the free transaction, and the always-checked carry-over row.
    expect(model.realized.totalItemsCount).toBe(3);
    expect(model.realized.checkedItemsCount).toBe(2);
  });
});

describe("separated accounts to point (PUL-389 CA30)", () => {
  const details = (separatedAccounts: BudgetDetails["separatedAccounts"]) =>
    ({
      budget: budget(),
      budgetLines: [line()],
      transactions: [],
      history: null,
      separatedAccounts,
    }) as BudgetDetails;

  it("groups what is left to point per account and counts it with the rest", () => {
    const model = buildCurrentMonthViewModel(
      details([
        {
          accountId: "dupont",
          accountName: "Chantier Dupont",
          budgetLines: [line({ id: "carreleur", name: "Carreleur" })],
          transactions: [transaction({ id: "tx-dupont" })],
        },
        {
          accountId: "done",
          accountName: "Rien à pointer",
          budgetLines: [
            line({ id: "x", checkedAt: "2026-08-02T00:00:00.000Z" }),
          ],
          transactions: [],
        },
      ]),
      { now: AUGUST_11, payDayOfMonth: null },
    );

    expect(model.separatedToPoint).toHaveLength(1);
    expect(model.separatedToPoint[0]?.accountName).toBe("Chantier Dupont");
    expect(model.separatedToPoint[0]?.items.map((item) => item.name)).toEqual(
      expect.arrayContaining(["Carreleur", "Courses"]),
    );
    expect(model.uncheckedItems.map((item) => item.name)).toEqual(["Loyer"]);
    expect(model.uncheckedCount).toBe(3);
    expect(model.uncheckedMovementCount).toBe(1);
  });
});

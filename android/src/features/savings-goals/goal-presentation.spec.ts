import type {
  SavingsGoal,
  SavingsGoalPlanMonth,
  SavingsGoalProgress,
  SavingsGoalWithdrawal,
} from "pulpe-shared";

import {
  goalHistory,
  goalRowFact,
  goalTileCaption,
  historySummary,
  monthRuns,
  pastRuns,
  pastTotal,
  planTitle,
  repairTitle,
  thisMonth,
  type Words,
} from "./goal-presentation";

const words: Words = {
  locale: "fr",
  currency: "CHF",
  t: (key, options) =>
    options === undefined ? key : `${key}:${Object.values(options).join("|")}`,
};

function month(
  overrides: Partial<SavingsGoalPlanMonth> = {},
): SavingsGoalPlanMonth {
  return {
    month: 3,
    year: 2027,
    state: "future",
    isLocked: false,
    hasBudget: true,
    isProvisionable: true,
    plannedAmount: 0,
    confirmedAmount: 0,
    plannedCumulative: 0,
    confirmedCumulative: 0,
    lines: [],
    ...overrides,
  };
}

describe("repairTitle", () => {
  it("names an unbroken range", () => {
    const months = [
      month({ month: 3 }),
      month({ month: 4 }),
      month({ month: 5 }),
    ];

    expect(repairTitle(months, words)).toBe(
      "goals.detail.plan.plan:goals.detail.range.to:mars|mai",
    );
  });

  it("counts the months when they have a gap", () => {
    const months = [
      month({ month: 3 }),
      month({ month: 5 }),
      month({ month: 6 }),
    ];

    expect(repairTitle(months, words)).toBe("goals.detail.plan.planCount:3");
  });

  it("names both months of a same-year pair, gap or not", () => {
    const months = [month({ month: 3 }), month({ month: 5 })];

    expect(repairTitle(months, words)).toBe(
      "goals.detail.plan.plan:goals.detail.range.and:mars|mai",
    );
  });

  it("counts a pair across two years with a month between", () => {
    const months = [month({ month: 11, year: 2026 }), month({ month: 1 })];

    expect(repairTitle(months, words)).toBe("goals.detail.plan.planCount:2");
  });

  it("has no title when nothing is repairable", () => {
    expect(repairTitle([month({ isProvisionable: false })], words)).toBeNull();
  });
});

describe("monthRuns", () => {
  it("splits the months ahead into funded and empty runs, current month apart", () => {
    const line = {
      budgetLineId: "11111111-1111-4111-8111-111111111111",
      amount: 100,
      checkedAt: null,
      isManuallyAdjusted: false,
    };
    const runs = monthRuns(
      [
        month({ month: 2, state: "current" }),
        month({ month: 3, plannedAmount: 100, lines: [line] }),
        month({ month: 4, plannedAmount: 100, lines: [line] }),
        month({ month: 5, state: "gap" }),
      ],
      words,
    );

    expect(runs.map((run) => run.kind)).toEqual(["planned", "empty"]);
    expect(runs[0].amount).toBe(200);
    expect(planTitle(runs, words)).toBe("goals.detail.plan.plan:mai");
  });
});

describe("thisMonth", () => {
  it("dates the pointing the short way, as the board does", () => {
    const row = thisMonth(
      [
        month({
          month: 12,
          year: 2026,
          state: "current",
          plannedAmount: 500,
          lines: [
            {
              budgetLineId: "11111111-1111-4111-8111-111111111111",
              amount: 500,
              checkedAt: "2026-12-18T12:00:00.000Z",
              isManuallyAdjusted: false,
            },
          ],
        }),
      ],
      "ACTIVE",
      words,
    );

    expect(row?.subtitle).toMatch(/18 déc/);
    expect(row?.subtitle).not.toMatch(/décembre/);
  });
});

describe("pastRuns", () => {
  const line = {
    budgetLineId: "11111111-1111-4111-8111-111111111111",
    amount: 500,
    checkedAt: "2026-10-02T09:00:00.000Z",
    isManuallyAdjusted: false,
  };
  const pointed = (monthNumber: number, cumulative: number) =>
    month({
      month: monthNumber,
      year: 2026,
      state: "past",
      plannedAmount: 500,
      confirmedAmount: 500,
      confirmedCumulative: cumulative,
      lines: [line],
    });

  it("groups the closed months into a run that adds up to the total beside the title", () => {
    const months = [
      pointed(7, 1000),
      pointed(8, 1500),
      pointed(9, 2000),
      pointed(10, 2500),
      month({ month: 11, year: 2026, state: "current" }),
    ];

    const runs = pastRuns(months, 500, words);

    expect(runs).toHaveLength(1);
    expect(runs[0].kind).toBe("past");
    expect(runs[0].amount).toBe(2500);
    expect(pastTotal(runs)).toBe(2500);
    expect(runs[0].subtitle).toContain("goals.detail.run.startPlus");
  });

  it("gives each later pointed run only what it added", () => {
    const months = [
      pointed(5, 500),
      month({ month: 6, year: 2026, state: "past", confirmedCumulative: 500 }),
      pointed(7, 1000),
    ];

    const runs = pastRuns(months, 0, words);

    expect(runs.map((run) => run.amount)).toEqual([500, null, 500]);
    expect(runs[2].subtitle).toBe("goals.history.pointed:1");
  });
});

describe("rangeTitle year", () => {
  it("names the year of a run that ends after the current year", () => {
    const months = [
      month({ month: 12, year: 2026, state: "current" }),
      month({ month: 1, year: 2027, plannedAmount: 500, lines: [{} as never] }),
      month({ month: 2, year: 2027, plannedAmount: 500, lines: [{} as never] }),
      month({ month: 3, year: 2027, plannedAmount: 500, lines: [{} as never] }),
    ];

    const [run] = monthRuns(months, words);

    expect(run.title).toBe("goals.detail.range.to:Janvier|mars 2027");
    expect(run.subtitle).toBe("goals.detail.run.planned:3");
  });
});

describe("goalHistory", () => {
  it("adds up to the saved figure and lists the newest month first", () => {
    const withdrawal: SavingsGoalWithdrawal = {
      transactionId: "33333333-3333-4333-8333-333333333333",
      budgetId: "44444444-4444-4444-8444-444444444444",
      name: "Retrait",
      transactionDate: "2027-02-10T12:00:00.000Z",
      amount: 50,
    };
    const history = goalHistory(
      {
        confirmed: 450,
        initialAmount: 100,
        months: [
          month({
            month: 1,
            state: "past",
            confirmedAmount: 200,
            plannedAmount: 200,
            confirmedCumulative: 300,
          }),
          month({
            month: 2,
            state: "current",
            confirmedAmount: 100,
            plannedAmount: 200,
            confirmedCumulative: 450,
          }),
        ],
      } as SavingsGoalProgress,
      [withdrawal],
      null,
    );

    expect(history.contributed).toBe(400);
    expect(100 + history.contributed - history.withdrawn).toBe(history.saved);
    expect(history.months.map((entry) => entry.month)).toEqual([2, 1]);
    expect(history.months[0].contribution?.percent).toBe(50);
    expect(history.months[1].initialAmount).toBe(100);
    expect(historySummary(history, words)).toBe(
      "goals.history.startAmount:100 CHF, goals.history.pointed:2, goals.history.withdrawalCount:1",
    );
  });
});

describe("goalRowFact", () => {
  const goal = (overrides: Partial<SavingsGoal> = {}) =>
    ({
      status: "ACTIVE",
      targetDate: "2027-11-30",
      ...overrides,
    }) as SavingsGoal;

  it("says a reached target waits for confirmation", () => {
    const fact = goalRowFact(
      goal(),
      { suggestCompletion: true } as SavingsGoalProgress,
      words,
    );

    expect(fact).toEqual({
      chip: "goals.list.fact.reached",
      text: "goals.list.fact.toConfirm",
    });
  });

  it("names the months still to plan next to the deadline", () => {
    const progress = {
      isOverdue: false,
      suggestCompletion: false,
      months: [month({ state: "past" }), month(), month()],
    } as SavingsGoalProgress;

    expect(goalRowFact(goal(), progress, words).text).toBe(
      "Novembre 2027 · goals.list.fact.toPlan:2",
    );
  });

  it("states a paused goal with a chip alone", () => {
    expect(goalRowFact(goal({ status: "PAUSED" }), undefined, words)).toEqual({
      chip: "goals.list.sections.PAUSED",
      text: null,
    });
  });
});

describe("goalTileCaption", () => {
  const goal = (overrides: Partial<SavingsGoal> = {}) =>
    ({
      status: "ACTIVE",
      targetDate: "2027-06-30",
      ...overrides,
    }) as SavingsGoal;
  const calm = {
    isOverdue: false,
    suggestCompletion: false,
    months: [month({ lines: [{} as never] })],
  } as SavingsGoalProgress;

  it("gives the deadline when nothing is left to plan", () => {
    expect(goalTileCaption(goal(), calm, words)).toEqual({
      text: "Juin 2027",
      isAction: false,
    });
  });

  it("offers the months to plan in place of the deadline, as an action", () => {
    const progress = { ...calm, months: [month(), month()] };

    expect(goalTileCaption(goal(), progress, words)).toEqual({
      text: "goals.list.fact.toPlan:2",
      isAction: true,
    });
  });

  it("says a passed deadline and a reached target plainly, never as an alert", () => {
    expect(
      goalTileCaption(goal(), { ...calm, isOverdue: true }, words),
    ).toEqual({ text: "goals.list.fact.overdue", isAction: false });
    expect(
      goalTileCaption(goal(), { ...calm, suggestCompletion: true }, words),
    ).toEqual({ text: "goals.list.fact.reached", isAction: false });
  });

  it("says nothing for a goal with no deadline and nothing to plan", () => {
    expect(goalTileCaption(goal({ targetDate: null }), calm, words)).toEqual({
      text: null,
      isAction: false,
    });
  });
});

import type {
  SavingsGoal,
  SavingsGoalPlanMonth,
  SavingsGoalProgress,
  SavingsGoalWithdrawal,
} from "pulpe-shared";

import { translateForLocale } from "@/core/i18n/i18n";

import {
  goalHero,
  futureLineRuns,
  goalHistory,
  goalTileCaption,
  historySummary,
  monthRuns,
  pastRuns,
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
    projectedCumulative: 0,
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

  it("shortens the months of a range over two years, too long for the button", () => {
    const months = [
      month({ month: 12, year: 2026 }),
      month({ month: 1 }),
      month({ month: 2 }),
    ];

    const title =
      "goals.detail.plan.plan:goals.detail.range.to:déc. 2026|févr. 2027";
    expect(repairTitle(months, words)).toBe(title);
    expect(planTitle(monthRuns(months, words), words)).toBe(title);
  });

  it("reads the same in Italian at the start of a title and after the verb", () => {
    const italian: Words = {
      locale: "it",
      currency: "CHF",
      t: (key, options) => translateForLocale("it", key, options),
    };
    const months = [9, 10, 11].map((index) => month({ month: index }));

    expect(repairTitle(months, italian)).toBe("Pianifica settembre - novembre");
    expect(monthRuns(months, italian)[0].title).toBe("Settembre - novembre");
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

  it("does not name a month that holds a planned withdrawal, started or not", () => {
    const months = [
      month({ month: 3 }),
      month({ month: 4, planWithdrawalConsumedAmount: 500 }),
      month({ month: 5, planLinkedWithdrawalAmount: 500 }),
    ];

    expect(repairTitle(months, words)).toBe("goals.detail.plan.plan:mars");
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

it("does not name a month outside the plan between two that hold a forecast", () => {
  const line = [{} as never];
  const runs = monthRuns(
    [
      month({ month: 5, lines: line }),
      month({ month: 6, lines: line }),
      month({ month: 7, state: "gap", isContributionEligible: false }),
      month({ month: 8, lines: line }),
    ],
    words,
  );

  expect(runs.map((run) => run.months.map((entry) => entry.month))).toEqual([
    [5, 6],
    [8],
  ]);
});

describe("months the plan cannot fill", () => {
  const line = [{} as never];
  const outside = { isContributionEligible: false };

  it.each([
    [
      "a past month without a forecast",
      [
        month({ month: 10, year: 2026, state: "gap", isLocked: true }),
        month({ month: 12, year: 2026, state: "current", lines: line }),
        month({ month: 1, lines: line }),
      ],
    ],
    [
      "the months before a start in March",
      [
        month({ month: 12, year: 2026, state: "current", ...outside }),
        month({ month: 1, state: "gap", ...outside }),
        month({ month: 2, state: "gap", ...outside }),
        month({ month: 3, lines: line }),
      ],
    ],
  ])("plans nothing in %s", (_, months) => {
    const runs = monthRuns(months, words);

    expect(runs.map((run) => run.kind)).toEqual(["planned"]);
    expect(planTitle(runs, words)).toBeNull();
    expect(
      goalTileCaption(
        { status: "ACTIVE", targetDate: "2027-06-30" } as SavingsGoal,
        { months } as SavingsGoalProgress,
        words,
      ),
    ).toEqual({ text: "Juin 2027", isAction: false });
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
    expect(runs[0].subtitle).toContain("goals.detail.run.startPlus");
  });

  it("has no run before the first closed month", () => {
    expect(pastRuns([month({ state: "current" })], 500, words)).toEqual([]);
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

  it("names both years of a run that changes year", () => {
    const line = [{} as never];
    const months = [
      month({ month: 12, year: 2026, state: "current" }),
      month({ month: 1, year: 2027, lines: line }),
      month({ month: 6, year: 2028, lines: line }),
    ];

    expect(monthRuns(months, words)[0].title).toBe(
      "goals.detail.range.to:Janvier 2027|juin 2028",
    );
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

  it("keeps a December withdrawal from outside the plan in December", () => {
    const history = goalHistory(
      {
        confirmed: 0,
        initialAmount: 0,
        months: [] as SavingsGoalPlanMonth[],
      } as SavingsGoalProgress,
      [
        {
          transactionId: "33333333-3333-4333-8333-333333333333",
          budgetId: "44444444-4444-4444-8444-444444444444",
          name: "Retrait",
          transactionDate: "2026-12-10T12:00:00.000Z",
          amount: 50,
        },
      ],
      null,
    );

    expect(history.months).toEqual([
      expect.objectContaining({ id: "2026-12", month: 12, year: 2026 }),
    ]);
  });
});

describe("goalHero", () => {
  const hero = (
    overrides: Partial<SavingsGoalProgress>,
    status: SavingsGoal["status"] = "ACTIVE",
  ) =>
    goalHero(
      {
        targetAmount: 6000,
        confirmed: 500,
        initialAmount: 0,
        startDate: null,
        targetDate: "2027-06-30",
        required: null,
        isOverdue: false,
        suggestCompletion: false,
        months: [],
        ...overrides,
      } as unknown as SavingsGoalProgress,
      status,
      words,
    );

  it.each([
    [8, 7],
    [2, 1],
    [1, null],
    [null, null],
  ])(
    "counts the months after the one being lived: %s left gives %s",
    (monthsRemaining, monthsLeft) => {
      const months = [month({ state: "current" })];
      expect(hero({ monthsRemaining, months }).monthsLeft).toBe(monthsLeft);
    },
  );

  it("takes no month off a plan that starts later", () => {
    // Seen in December, March to June: four months to pay.
    const months = [
      month({
        month: 12,
        year: 2026,
        state: "current",
        isContributionEligible: false,
      }),
      month(),
    ];
    expect(hero({ monthsRemaining: 4, months }).monthsLeft).toBe(4);
  });

  it("spans a goal that ends in December inside its own year", () => {
    expect(
      hero({ startDate: "2026-12-01", targetDate: "2027-12-31" }).dateLine,
    ).toBe("Décembre 2026 → décembre 2027");
  });

  it("is on its ordinary path only while active, on time and not reached", () => {
    expect(hero({}).isOrdinary).toBe(true);
    expect(hero({}, "PAUSED").isOrdinary).toBe(false);
    expect(hero({ isOverdue: true }).isOrdinary).toBe(false);
    expect(hero({ suggestCompletion: true }).isOrdinary).toBe(false);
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
    ).toEqual({ text: "goals.list.fact.overdue:juin", isAction: false });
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

describe("futureLineRuns", () => {
  const line = (year: number, monthNumber: number, amount = 500) => ({
    budgetLineId: `${year}-${monthNumber}-${amount}`,
    year,
    month: monthNumber,
    amount,
  });

  it("holds an unbroken run of a year in one row, and never crosses into the next", () => {
    const lines = [6, 5, 4, 3, 2, 1].map((each) => line(2027, each));

    expect(futureLineRuns([...lines, line(2026, 12, 600)], words)).toEqual([
      { title: "Décembre 2026", count: 1, monthly: 600, total: 600 },
      {
        title: "goals.detail.range.to:Janvier|juin 2027",
        count: 6,
        monthly: 500,
        total: 3000,
      },
    ]);
  });

  it("breaks at a gap, adds up two forecasts of a month, and cites no amount when the months differ", () => {
    expect(
      futureLineRuns(
        [line(2027, 1), line(2027, 3, 200), line(2027, 3, 100), line(2027, 4)],
        words,
      ),
    ).toEqual([
      { title: "Janvier 2027", count: 1, monthly: 500, total: 500 },
      {
        title: "goals.detail.range.and:Mars|avril 2027",
        count: 2,
        monthly: null,
        total: 800,
      },
    ]);
  });
});

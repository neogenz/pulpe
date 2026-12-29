import type { SavingsGoalPlanMonth, SavingsGoalProgress } from "pulpe-shared";

import {
  availableStep,
  buildPlanApply,
  canRepairPlan,
  repairChanges,
  amountScale,
  isEditablePlanMonth,
  simulatedBalances,
  uniformAmount,
  monthKey,
  pinnedAdjustments,
  planChanges,
  planVerdict,
  readRecap,
  redistributedOverrides,
  simulatePlan,
} from "./plan-simulator";

function month(
  overrides: Partial<SavingsGoalPlanMonth> = {},
): SavingsGoalPlanMonth {
  return {
    month: 8,
    year: 2026,
    state: "future",
    isLocked: false,
    isContributionEligible: true,
    hasBudget: true,
    plannedAmount: 200,
    confirmedAmount: 0,
    plannedCumulative: 200,
    confirmedCumulative: 0,
    projectedCumulative: 0,
    lines: [
      {
        budgetLineId: "11111111-1111-4111-8111-111111111111",
        amount: 200,
        checkedAt: null,
        isManuallyAdjusted: false,
      },
    ],
    ...overrides,
  };
}

function progress(
  months: SavingsGoalPlanMonth[],
  overrides: Partial<SavingsGoalProgress> = {},
): SavingsGoalProgress {
  return {
    goalId: "22222222-2222-4222-8222-222222222222",
    status: "ACTIVE",
    startDate: null,
    targetAmount: 1000,
    targetDate: null,
    plannedCumulative: 0,
    plannedProjection: 0,
    confirmed: 0,
    achievementPercent: 0,
    monthsElapsed: 1,
    monthsRemaining: months.length,
    isOverdue: false,
    pace: 0,
    confirmedPace: 0,
    required: null,
    projected: null,
    paceStatus: null,
    suggestCompletion: false,
    linkedLineCount: months.length,
    cumulativeGap: 0,
    estimatedCompletion: null,
    initialAmount: 0,
    months,
    originalTargetAmount: null,
    originalCurrency: null,
    targetCurrency: null,
    exchangeRate: null,
    ...overrides,
  };
}

describe("isEditablePlanMonth", () => {
  it("keeps a past cycle out of reach", () => {
    expect(isEditablePlanMonth(month({ isLocked: true }))).toBe(false);
  });

  it("keeps a month whose withdrawal is already driven by the plan out of reach", () => {
    expect(isEditablePlanMonth(month({ planOnlyWithdrawalAmount: 150 }))).toBe(
      false,
    );
  });

  it("opens a month with an unchecked line", () => {
    expect(isEditablePlanMonth(month())).toBe(true);
  });

  it("opens a month with no budget yet", () => {
    expect(
      isEditablePlanMonth(month({ lines: [], isProvisionable: true })),
    ).toBe(true);
  });
});

describe("pinnedAdjustments", () => {
  it("pins a withdrawal month at the movement it already shows", () => {
    const withdrawal = month({
      month: 9,
      planOnlyWithdrawalAmount: 150,
      remainingPlannedWithdrawalAmount: 150,
    });

    expect(pinnedAdjustments([month(), withdrawal])).toEqual([
      { month: 9, year: 2026, amount: -150 },
    ]);
  });
});

describe("simulatePlan", () => {
  it("leaves the plan alone when nothing is overridden", () => {
    const months = [month({ month: 8 }), month({ month: 9 })];
    const result = simulatePlan(months, progress(months), {});

    expect(result.simulatedFinal).toBe(400);
    expect(planChanges(result)).toHaveLength(0);
  });

  it("carries an override into the total", () => {
    const months = [month({ month: 8 }), month({ month: 9 })];
    const result = simulatePlan(months, progress(months), {
      [monthKey({ month: 9, year: 2026 })]: 500,
    });

    expect(result.simulatedFinal).toBe(700);
    expect(planChanges(result).map((change) => change.month)).toEqual([9]);
  });

  it("starts from the amount already put aside", () => {
    const months = [month()];
    const result = simulatePlan(
      months,
      progress(months, { initialAmount: 300 }),
      {},
    );

    expect(result.simulatedFinal).toBe(500);
  });
});

describe("redistributedOverrides", () => {
  it("spreads what is left over the editable months", () => {
    const months = [month({ month: 8 }), month({ month: 9 })];

    expect(redistributedOverrides(months, progress(months), {})).toEqual({
      overrides: {
        [monthKey({ month: 8, year: 2026 })]: 500,
        [monthKey({ month: 9, year: 2026 })]: 500,
      },
      perMonth: 500,
    });
  });

  it("keeps the amount typed in a month and spreads the rest over the others", () => {
    const months = [12, 1, 2, 3, 4, 5, 6].map((each) =>
      month({ month: each, year: each === 12 ? 2026 : 2027 }),
    );
    const december = monthKey({ month: 12, year: 2026 });

    const result = redistributedOverrides(
      months,
      progress(months, { targetAmount: 3500 }),
      { [december]: 1000 },
    );

    expect(result?.perMonth).toBe(416.67);
    expect(result?.overrides).not.toHaveProperty(`${december}`);
    expect(Object.keys(result?.overrides ?? {})).toHaveLength(6);
  });

  it("gives up when no month can move", () => {
    const months = [month({ isLocked: true })];

    expect(redistributedOverrides(months, progress(months), {})).toBeNull();
  });

  it("lands on the target once applied", () => {
    const months = [month({ month: 8 }), month({ month: 9 })];
    const spread = redistributedOverrides(months, progress(months), {});
    const result = simulatePlan(
      months,
      progress(months),
      spread?.overrides ?? {},
    );

    expect(result.simulatedFinal).toBe(1000);
    expect(result.isTargetMet).toBe(true);
  });
});

describe("buildPlanApply", () => {
  it("spreads a month's amount over its unchecked lines", () => {
    const months = [month()];
    const result = simulatePlan(months, progress(months), {
      [monthKey({ month: 8, year: 2026 })]: 320,
    });

    expect(buildPlanApply(planChanges(result))).toEqual({
      monthAdjustments: [
        {
          budgetLineId: "11111111-1111-4111-8111-111111111111",
          amount: 320,
        },
      ],
      missingMonthAdjustments: [],
    });
  });

  it("asks for a period when the month carries no budget yet", () => {
    const months = [month({ lines: [], isProvisionable: true })];
    const result = simulatePlan(months, progress(months), {
      [monthKey({ month: 8, year: 2026 })]: 400,
    });

    expect(buildPlanApply(planChanges(result))).toEqual({
      monthAdjustments: [],
      missingMonthAdjustments: [{ month: 8, year: 2026, amount: 400 }],
    });
  });

  it("refuses to send an empty plan", () => {
    expect(buildPlanApply([])).toBeNull();
  });

  it("drops a creation left at zero", () => {
    const months = [month({ lines: [], isProvisionable: true })];
    const result = simulatePlan(months, progress(months), {
      [monthKey({ month: 8, year: 2026 })]: 0,
    });

    expect(buildPlanApply(planChanges(result))).toBeNull();
  });
});

describe("planVerdict", () => {
  it("names the month the target is reached", () => {
    const months = [month({ month: 8 }), month({ month: 9 })];
    const result = simulatePlan(months, progress(months), {
      [monthKey({ month: 8, year: 2026 })]: 1000,
    });

    expect(planVerdict(result)).toEqual({
      kind: "attained",
      month: 8,
      year: 2026,
    });
  });

  it("names what is missing when the plan falls short", () => {
    const months = [month()];
    const result = simulatePlan(months, progress(months), {});

    expect(planVerdict(result)).toEqual({ kind: "missing", amount: 800 });
  });

  it("states the total when there is no target", () => {
    const months = [month()];
    const result = simulatePlan(
      months,
      progress(months, { targetAmount: null }),
      {},
    );

    expect(planVerdict(result)).toEqual({ kind: "total", amount: 200 });
  });
});

describe("repair", () => {
  const gap = month({
    month: 9,
    isProvisionable: true,
    plannedAmount: 0,
    plannedCumulative: 0,
    lines: [],
  });

  it("creates one forecast per repairable month at the amount still asked", () => {
    const plan = progress([month(), gap], { required: 150.001 });

    expect(canRepairPlan(plan)).toBe(true);
    const apply = buildPlanApply(repairChanges(plan));
    expect(apply?.missingMonthAdjustments).toEqual([
      { month: 9, year: 2026, amount: 150.01 },
    ]);
  });

  it("leaves out a month whose planned withdrawal has started", () => {
    const frozen = month({
      ...gap,
      month: 10,
      planWithdrawalConsumedAmount: 500,
    });
    const plan = progress([gap, frozen], { required: 150 });

    expect(repairChanges(plan).map((change) => change.month)).toEqual([9]);
    expect(canRepairPlan(progress([frozen], { required: 150 }))).toBe(false);
  });

  it("leaves out a month whose planned withdrawal is still to come", () => {
    const withdrawing = month({
      ...gap,
      month: 10,
      planLinkedWithdrawalAmount: 500,
    });
    const plan = progress([withdrawing], { required: 150 });

    expect(canRepairPlan(plan)).toBe(false);
    expect(repairChanges(plan)).toEqual([]);
  });

  it("offers no repair without a month to fill or a pace to hold", () => {
    expect(canRepairPlan(progress([month()], { required: 150 }))).toBe(false);
    expect(canRepairPlan(progress([gap], { required: 0 }))).toBe(false);
    expect(canRepairPlan(progress([gap], { required: null }))).toBe(false);
  });
});

describe("availableStep", () => {
  it.each([
    { planned: 200, held: 0, amount: 500, step: 300 },
    { planned: 200, held: 300, amount: 500, step: 200 },
    { planned: 200, held: 1000, amount: 500, step: 0 },
    { planned: 1000, held: 1000, amount: 100, step: 0 },
    // As floats, 100.1 + 200.2 is 300.29999999999995.
    { planned: 200, held: 100.1 + 200.2, amount: 300.3, step: 0 },
  ])(
    "takes $step from a month holding $held when its forecast goes from $planned to $amount",
    ({ planned, held, amount, step }) => {
      const timeline = [
        month({ plannedAmount: planned, confirmedAmount: held }),
      ];
      const [change] = planChanges(
        simulatePlan(timeline, progress(timeline), {
          [monthKey(timeline[0])]: amount,
        }),
      );

      expect(availableStep(change)).toBe(step);
    },
  );
});

describe("readRecap", () => {
  const timeline = [
    month({
      month: 12,
      year: 2026,
      hasBudget: false,
      isProvisionable: true,
      plannedAmount: 0,
      lines: [],
    }),
    month({
      month: 1,
      year: 2027,
      hasBudget: false,
      isProvisionable: true,
      plannedAmount: 0,
      lines: [],
    }),
    month({
      month: 2,
      year: 2027,
      hasBudget: false,
      isProvisionable: true,
      plannedAmount: 0,
      lines: [],
    }),
  ];
  const plan = progress(timeline, {
    targetAmount: 700,
    targetDate: "2027-02-28",
  });
  const simulation = simulatePlan(timeline, plan, {
    [monthKey(timeline[0])]: 400,
    [monthKey(timeline[1])]: 400,
    [monthKey(timeline[2])]: 400,
  });
  const changes = planChanges(simulation);
  const attained = simulation.attainedPeriod;

  it("names the months to create, with their one amount, and notes the target and the deadline", () => {
    const reading = readRecap(changes, plan, attained);

    expect(reading.isAllNew).toBe(true);
    expect(reading.created).toMatchObject({
      first: { month: 12, year: 2026 },
      last: { month: 2, year: 2027 },
      count: 3,
      amount: 400,
    });
    // 400, 800, 1200 against 700: the target is crossed in January, February is the deadline.
    expect(reading.notes).toEqual([
      null,
      { kind: "target" },
      { kind: "deadline", total: 1200 },
    ]);
    expect(reading.isSameEffect).toBe(true);
  });

  it("keeps the deadline on its month when a withdrawal is planned after it", () => {
    const withdrawal = month({
      month: 3,
      year: 2027,
      isContributionEligible: false,
      plannedAmount: 0,
      lines: [],
    });
    const longer = { ...plan, months: [...timeline, withdrawal] };

    expect(readRecap(changes, longer, attained).notes[2]).toEqual({
      kind: "deadline",
      total: 1200,
    });
  });

  it("names no deadline for a goal that has none", () => {
    expect(
      readRecap(changes, { ...plan, targetDate: null }, attained).notes,
    ).toEqual([null, { kind: "target" }, null]);
  });

  it("never calls a month to create one whose budget already exists", () => {
    const existing = timeline.map((entry) => ({ ...entry, hasBudget: true }));
    const repaired = planChanges(
      simulatePlan(existing, plan, {
        [monthKey(existing[0])]: 400,
        [monthKey(existing[1])]: 400,
      }),
    );
    const reading = readRecap(repaired, plan, null);

    expect(repaired).toHaveLength(2);
    expect(reading.created).toBeNull();
    // The forecast is still added to it, not updated.
    expect(reading.isAllNew).toBe(true);
  });

  it("has no single amount when the months differ", () => {
    const uneven = planChanges(
      simulatePlan(timeline, plan, {
        [monthKey(timeline[0])]: 400,
        [monthKey(timeline[1])]: 300,
        [monthKey(timeline[2])]: 300,
      }),
    );
    const reading = readRecap(uneven, plan, null);

    expect(reading.created?.amount).toBeNull();
    expect(reading.isSameEffect).toBe(false);
  });

  it("is not one effect for a single change or for months with a gap", () => {
    const all = planChanges(
      simulatePlan(timeline, plan, {
        [monthKey(timeline[0])]: 400,
        [monthKey(timeline[1])]: 400,
        [monthKey(timeline[2])]: 400,
      }),
    );

    expect(readRecap(all.slice(0, 1), plan, null).isSameEffect).toBe(false);
    expect(readRecap([all[0], all[2]], plan, null).isSameEffect).toBe(false);
  });

  describe("when the first month already holds pointed savings", () => {
    const held = [
      month({ month: 12, year: 2026, confirmedAmount: 1000 }),
      month({ month: 1, year: 2027 }),
      month({ month: 2, year: 2027 }),
    ];

    it("does not note the target on a month that comes after it was reached", () => {
      const reached = progress(held, { targetAmount: 1000 });
      const spread = redistributedOverrides(held, reached, {});
      const simulated = simulatePlan(held, reached, spread?.overrides ?? {});
      const reading = readRecap(
        planChanges(simulated),
        reached,
        simulated.attainedPeriod,
      );

      expect(reading.notes).toEqual([null, null]);
    });

    it("does not say every month loses the same", () => {
      const goal = progress(held, { targetAmount: 1200 });
      const changes = planChanges(
        simulatePlan(
          held,
          goal,
          Object.fromEntries(held.map((entry) => [monthKey(entry), 300])),
        ),
      );

      expect(changes).toHaveLength(3);
      expect(readRecap(changes, goal, null).isSameEffect).toBe(false);
    });
  });

  it("marks the months to create among months that already have a budget", () => {
    const mixed = [month({ month: 11, year: 2026 }), ...timeline.slice(0, 1)];
    const mixedPlan = progress(mixed, {
      targetAmount: 5000,
      targetDate: "2026-12-31",
    });
    const reading = readRecap(
      planChanges(
        simulatePlan(mixed, mixedPlan, {
          [monthKey(mixed[0])]: 300,
          [monthKey(mixed[1])]: 300,
        }),
      ),
      mixedPlan,
      null,
    );

    expect(reading.isAllNew).toBe(false);
    expect(reading.notes[0]).toBeNull();
    expect(reading.notes[1]).toEqual({ kind: "deadline", total: 600 });
  });
});

describe("the one monthly amount", () => {
  const empty = (month: number, year: number) => month_({ month, year });
  function month_(overrides: Partial<SavingsGoalPlanMonth>) {
    return month({
      hasBudget: false,
      isProvisionable: true,
      plannedAmount: 0,
      lines: [],
      ...overrides,
    });
  }
  const timeline = [empty(12, 2026), empty(1, 2027), empty(2, 2027)];
  const plan = progress(timeline, { targetAmount: 1200 });

  it("offers the amount that just reaches the target, the plan's own and a firmer one", () => {
    expect(amountScale(timeline, plan, 500)).toEqual({
      max: 1100,
      step: 10,
      chips: [
        { amount: 400, isRequired: true },
        { amount: 500, isRequired: false },
        { amount: 700, isRequired: false },
      ],
    });
  });

  it("reaches the target with the required amount when a month already holds pointed savings", () => {
    const started = [
      month({ month: 12, year: 2026, state: "current", confirmedAmount: 100 }),
      ...timeline.slice(1),
    ];
    const required = amountScale(started, plan, 200)?.chips.find(
      (chip) => chip.isRequired,
    );
    const all = simulatePlan(
      started,
      plan,
      Object.fromEntries(
        started.map((entry) => [monthKey(entry), required?.amount ?? 0]),
      ),
    );

    expect(required?.amount).toBe(400);
    expect(planVerdict(all).kind).toBe("attained");
    // The same figure « Répartir le reste » spreads.
    expect(redistributedOverrides(started, plan, {})?.perMonth).toBe(400);
  });

  it("asks the other months only for what an open month does not hold yet", () => {
    const started = [
      month({ month: 12, year: 2026, state: "current", confirmedAmount: 1000 }),
      ...timeline.slice(1),
    ];
    const spread = redistributedOverrides(started, plan, {});
    const applied = simulatePlan(started, plan, spread?.overrides ?? {});

    expect(amountScale(started, plan, null)?.chips[0]).toEqual({
      amount: 100,
      isRequired: true,
    });
    expect(spread?.perMonth).toBe(100);
    expect(applied.simulatedFinal).toBe(1200);
    // December already holds more than its share: its forecast is left alone.
    expect(planChanges(applied).map((change) => change.month)).toEqual([1, 2]);
  });

  it("asks no franc more than the centimes already saved leave to find", () => {
    // 1756 over two months: as floats, 1756.0000000000002 rounds up to 879.
    const saved = [189.49, 656.43, 479.44].map((confirmedAmount, index) =>
      month({
        month: 9 + index,
        state: "past",
        isLocked: true,
        plannedAmount: 0,
        confirmedAmount,
        lines: [],
      }),
    );
    const months = [...saved, ...timeline.slice(1, 3)];
    const required = amountScale(
      months,
      progress(months, { targetAmount: 3081.36 }),
      200,
    )?.chips.find((chip) => chip.isRequired);

    expect(required?.amount).toBe(878);
  });

  it("rounds the required amount up, so that the months reach the target", () => {
    // 1000 over three months is 333.34 a month.
    const chips = amountScale(
      timeline,
      progress(timeline, { targetAmount: 1000 }),
      null,
    )?.chips;

    expect(chips?.[0]).toEqual({ amount: 334, isRequired: true });
  });

  it("does not offer the same amount twice when the plan already is the required one", () => {
    const chips = amountScale(timeline, plan, 400)?.chips ?? [];

    expect(chips.map((chip) => chip.amount)).toEqual([400, 600]);
    expect(chips[0].isRequired).toBe(true);
  });

  it("has no scale when no month can still move", () => {
    const locked = [
      month_({ month: 8, year: 2026, planOnlyWithdrawalAmount: 100 }),
    ];

    expect(amountScale(locked, progress(locked), 0)).toBeNull();
  });

  it("offers no amount of the plan's own when its months differ, and still reaches past the highest", () => {
    const uneven = timeline.map((each, index) => ({
      ...each,
      plannedAmount: index === 0 ? 900 : 300,
    }));

    expect(amountScale(uneven, plan, null)).toMatchObject({
      max: 2000,
      chips: [
        { amount: 400, isRequired: true },
        { amount: 1300, isRequired: false },
      ],
    });
  });

  it("reads the plan's figure to the centime, and none when the months differ", () => {
    const simulation = simulatePlan(timeline, plan, {
      [monthKey(timeline[0])]: 300,
      [monthKey(timeline[1])]: 400,
      [monthKey(timeline[2])]: 500,
    });

    expect(uniformAmount(simulation.months)).toBeNull();

    const even = simulatePlan(
      timeline,
      plan,
      Object.fromEntries(timeline.map((each) => [monthKey(each), 333.34])),
    );
    expect(uniformAmount(even.months)).toBe(333.34);
  });

  it("draws the simulated running total, month after month", () => {
    const simulation = simulatePlan(timeline, plan, {
      [monthKey(timeline[0])]: 400,
      [monthKey(timeline[1])]: 400,
      [monthKey(timeline[2])]: 400,
    });

    expect(simulatedBalances(simulation).map(({ balance }) => balance)).toEqual(
      [400, 800, 1200],
    );
  });

  it("starts the drawing on the current month", () => {
    const months = [
      month({ month: 6, state: "past", isLocked: true }),
      month({ month: 7, state: "current" }),
      month({ month: 8 }),
    ];

    expect(
      simulatedBalances(simulatePlan(months, progress(months), {})).map(
        (each) => each.month,
      ),
    ).toEqual([7, 8]);
  });
});

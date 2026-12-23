import {
  allocateMonthAmountToLines,
  type BudgetPeriod,
  currentPlanMovement,
  isContributivePlanMonth,
  isOpenPlanMonth,
  moneyDifference,
  periodIndex,
  redistributeRemainingEffort,
  type SavingsGoalPlanApply,
  type SavingsGoalPlanMonth,
  type SavingsGoalProgress,
  type SavingsPlanAdjustment,
  type SavingsPlanSimulatedMonth,
  type SavingsPlanSimulationResult,
  type SavingsPlanTimelineMonth,
  simulateSavingsPlan,
} from "pulpe-shared";

import { roundUpToCentime } from "./round-up-to-centime";

/** `year * 12 + month` — the key `simulateSavingsPlan` adjustments are matched on. */
export function monthKey(period: { month: number; year: number }): number {
  return period.year * 12 + period.month;
}

/**
 * A month whose withdrawal the plan already drives.
 *
 * Editing one means replacing that withdrawal, which the wire expresses through
 * `planWithdrawalAdjustments` and a destination the user has to pick. Android
 * has no entry point for a negative movement, so these months are pinned at
 * what they already say and left out of every edit — the simulation then
 * matches what applying would write.
 */
export function hasManagedWithdrawal(month: SavingsPlanTimelineMonth): boolean {
  return (
    (month.planOnlyWithdrawalAmount ?? 0) +
      (month.planLinkedWithdrawalAmount ?? 0) >
    0
  );
}

export function isEditablePlanMonth(month: SavingsPlanTimelineMonth): boolean {
  return isContributivePlanMonth(month) && !hasManagedWithdrawal(month);
}

/** Baseline movements of the months an edit must never move. */
export function pinnedAdjustments(
  timeline: SavingsPlanTimelineMonth[],
): SavingsPlanAdjustment[] {
  return timeline
    .filter(
      (month) => isContributivePlanMonth(month) && !isEditablePlanMonth(month),
    )
    .map((month) => ({
      month: month.month,
      year: month.year,
      amount: currentPlanMovement(month),
    }));
}

export type PlanOverrides = Readonly<Record<number, number>>;

function adjustmentsOf(
  timeline: SavingsPlanTimelineMonth[],
  overrides: PlanOverrides,
): SavingsPlanAdjustment[] {
  return timeline
    .filter((month) => overrides[monthKey(month)] !== undefined)
    .map((month) => ({
      month: month.month,
      year: month.year,
      amount: overrides[monthKey(month)],
    }));
}

export function simulatePlan(
  timeline: SavingsPlanTimelineMonth[],
  progress: SavingsGoalProgress,
  overrides: PlanOverrides,
): SavingsPlanSimulationResult {
  return simulateSavingsPlan({
    timeline,
    targetAmount: progress.targetAmount,
    adjustments: [
      ...pinnedAdjustments(timeline),
      ...adjustmentsOf(timeline, overrides),
    ],
    initialAmount: progress.initialAmount,
  });
}

/**
 * « Répartir le reste »: spreads what is left to save over the editable months,
 * cent-exact. Months carrying a withdrawal keep their movement, and the months
 * the user typed an amount into keep theirs.
 */
export function redistributedOverrides(
  timeline: SavingsPlanTimelineMonth[],
  progress: SavingsGoalProgress,
  typed: PlanOverrides,
): { overrides: PlanOverrides; perMonth: number } | null {
  const result = redistributeRemainingEffort({
    timeline,
    targetAmount: progress.targetAmount,
    pinnedAdjustments: [
      ...pinnedAdjustments(timeline),
      ...adjustmentsOf(timeline, typed),
    ],
    initialAmount: progress.initialAmount,
  });
  if (!result.isDistributable) return null;

  return {
    overrides: Object.fromEntries(
      result.adjustments.map((adjustment) => [
        monthKey(adjustment),
        adjustment.amount,
      ]),
    ),
    perMonth: result.perRemainingMonth,
  };
}

/**
 * The months a plan would actually write. A creation left at zero describes
 * nothing to create, so it is dropped rather than carried to the server.
 */
export function planChanges(
  result: SavingsPlanSimulationResult,
): SavingsPlanSimulatedMonth[] {
  return result.months.filter(
    (month) =>
      isEditablePlanMonth(month) &&
      month.isAdjusted &&
      !(month.isProvisionable === true && month.simulatedAmount === 0),
  );
}

/**
 * Turns the edited months into the two legs the plan endpoint accepts: the
 * amount of a materialised month is spread over its unchecked lines, and a
 * month with no budget yet is asked for as a period.
 *
 * Returns null when there is nothing to write — an empty plan is refused by
 * the schema, so it must never be sent.
 */
export function buildPlanApply(
  changes: SavingsPlanSimulatedMonth[],
): SavingsGoalPlanApply | null {
  const monthAdjustments = changes
    .filter((month) => isOpenPlanMonth(month))
    .flatMap((month) =>
      allocateMonthAmountToLines(
        month.lines.map((line) => ({
          budgetLineId: line.budgetLineId,
          amount: line.amount,
          checkedAt: line.checkedAt,
        })),
        month.simulatedAmount,
      ),
    );

  const missingMonthAdjustments = changes
    .filter(
      (month) => month.isProvisionable === true && month.simulatedAmount > 0,
    )
    .map((month) => ({
      month: month.month,
      year: month.year,
      amount: month.simulatedAmount,
    }));

  if (monthAdjustments.length === 0 && missingMonthAdjustments.length === 0) {
    return null;
  }
  return { monthAdjustments, missingMonthAdjustments };
}

export function planVerdict(
  result: SavingsPlanSimulationResult,
):
  | { kind: "total"; amount: number }
  | { kind: "missing"; amount: number }
  | { kind: "attained"; month: number; year: number } {
  if (result.gapToTarget === null) {
    return { kind: "total", amount: result.simulatedFinal };
  }
  if (result.attainedPeriod === null) {
    return { kind: "missing", amount: Math.max(0, result.gapToTarget) };
  }
  return { kind: "attained", ...result.attainedPeriod };
}

/** What a repair puts in each month it fills: the pace the goal still asks for. */
export function repairAmount(progress: SavingsGoalProgress): number | null {
  if (progress.required === null) return null;
  const amount = roundUpToCentime(progress.required);
  return amount > 0 ? amount : null;
}

/**
 * The months the repair can write a linked forecast into. The server also calls
 * provisionable a month that holds a planned withdrawal: the simulation pins it,
 * and throws on it once the withdrawal has started.
 */
export function repairableMonths(
  months: SavingsGoalPlanMonth[],
): SavingsGoalPlanMonth[] {
  return months.filter(
    (month) =>
      month.hasBudget === true &&
      month.isProvisionable === true &&
      isEditablePlanMonth(month),
  );
}

/** An active goal that still asks for money, with a month a forecast can be created in. */
export function canRepairPlan(progress: SavingsGoalProgress): boolean {
  return (
    progress.status === "ACTIVE" &&
    repairAmount(progress) !== null &&
    repairableMonths(progress.months).length > 0
  );
}

/**
 * The forecasts a repair would create, as the months the apply recap lists.
 * Goes through the same simulation as the plan editor, so the recap and the
 * write cannot disagree.
 */
export function repairChanges(
  progress: SavingsGoalProgress,
): SavingsPlanSimulatedMonth[] {
  const amount = repairAmount(progress);
  if (amount === null) return [];
  const overrides = Object.fromEntries(
    repairableMonths(progress.months).map((month) => [monthKey(month), amount]),
  );
  return planChanges(simulatePlan(progress.months, progress, overrides));
}

/** What the apply recap says around the list of months. */
export interface RecapReading {
  /** No month holds a forecast yet: the list then says « à ajouter ». */
  isAllNew: boolean;
  /** The months without a budget, which the banner names. `amount` is null when they differ. */
  created: {
    first: BudgetPeriod;
    last: BudgetPeriod;
    count: number;
    amount: number | null;
  } | null;
  /** The note under each month, in the order of `changes`. */
  notes: RecapNote[];
  /** The same movement in every month, so one block speaks for all. */
  isSameEffect: boolean;
}

export type RecapNote =
  | { kind: "deadline"; total: number }
  | { kind: "target" }
  | { kind: "toCreate" }
  | null;

export function readRecap(
  changes: SavingsPlanSimulatedMonth[],
  progress: Pick<SavingsGoalProgress, "targetAmount" | "targetDate" | "months">,
): RecapReading {
  // A forecast can also be created in a month whose budget already exists.
  const isNew = (month: SavingsPlanSimulatedMonth) =>
    month.isProvisionable === true && month.hasBudget !== true;
  const created = changes.filter(isNew);
  const isAllNew = changes.every((month) => month.isProvisionable === true);
  // The months go on past the deadline while a withdrawal is planned there.
  const deadline =
    progress.targetDate === null
      ? undefined
      : progress.months.findLast(
          (month) => month.isContributionEligible !== false,
        );
  const target = progress.targetAmount;
  const attained = changes.find(
    (month) => target !== null && month.simulatedCumulative >= target,
  );
  const increases = changes.map(
    (month) => month.simulatedAmount - currentPlanMovement(month),
  );

  return {
    isAllNew,
    created:
      created.length === 0
        ? null
        : {
            first: created[0],
            last: created[created.length - 1],
            count: created.length,
            amount: created.every(
              (month) => month.simulatedAmount === created[0].simulatedAmount,
            )
              ? created[0].simulatedAmount
              : null,
          },
    notes: changes.map((month) => {
      if (
        deadline !== undefined &&
        month.month === deadline.month &&
        month.year === deadline.year
      ) {
        return { kind: "deadline", total: month.simulatedCumulative };
      }
      if (month === attained) return { kind: "target" };
      return created.length < changes.length && isNew(month)
        ? { kind: "toCreate" }
        : null;
    }),
    isSameEffect:
      changes.length > 1 &&
      increases.every((increase) => increase === increases[0]) &&
      changes.every(
        (month, index) =>
          index === 0 ||
          periodIndex(month) === periodIndex(changes[index - 1]) + 1,
      ),
  };
}

/** The one monthly amount the slider and its chips move. */
export interface AmountScale {
  max: number;
  step: number;
  /** Ascending, without duplicates; the one the target needs is flagged. */
  chips: { amount: number; isRequired: boolean }[];
}

function roundUpTo(value: number, unit: number): number {
  return Math.ceil(value / unit) * unit;
}

/** What every editable month holds, or null when they differ: no month holds their mean. */
export function uniformAmount(
  months: SavingsPlanSimulatedMonth[],
): number | null {
  const amounts = months
    .filter(isEditablePlanMonth)
    .map((month) => month.simulatedAmount);
  return amounts.every((amount) => amount === amounts[0])
    ? (amounts[0] ?? 0)
    : null;
}

/**
 * The slider's range and the three amounts offered as chips: the one that just
 * reaches the target, the one the plan holds, and a firmer pace than either.
 * « Just reaches » is worked out on the shared simulation, so it is the figure
 * the verdict will confirm.
 */
export function amountScale(
  timeline: SavingsPlanTimelineMonth[],
  progress: SavingsGoalProgress,
  current: number | null,
): AmountScale | null {
  const editable = timeline.filter(isEditablePlanMonth);
  if (editable.length === 0) return null;

  let required: number | null = null;
  if (progress.targetAmount !== null) {
    const none = simulatePlan(
      timeline,
      progress,
      Object.fromEntries(editable.map((month) => [monthKey(month), 0])),
    );
    // What a month already holds pointed is part of its amount, not on top of it.
    const confirmed = editable.reduce(
      (sum, month) => sum + month.confirmedAmount,
      0,
    );
    required = Math.max(
      0,
      Math.ceil(
        moneyDifference(
          progress.targetAmount,
          none.simulatedFinal - confirmed,
        ) / editable.length,
      ),
    );
  }
  const highest = current ?? Math.max(...editable.map(currentPlanMovement));
  const firm = roundUpTo(Math.max(required ?? 0, highest) * 1.4, 50);
  const amounts = [...new Set([required, current, firm])]
    .filter((amount): amount is number => amount !== null && amount > 0)
    .sort((left, right) => left - right);
  const max = roundUpTo(Math.max(...amounts, 100) * 1.5, 100);

  return {
    max,
    step: max >= 200 ? 10 : 1,
    chips: amounts.map((amount) => ({
      amount,
      isRequired: amount === required,
    })),
  };
}

/**
 * The plan being tried, month after month from the current one: what came
 * before no longer moves. A plan with nothing left ahead is drawn whole.
 */
export function simulatedBalances(simulation: SavingsPlanSimulationResult) {
  const current = simulation.months.findIndex(
    (month) => month.state === "current",
  );
  const from =
    current >= 0 && current < simulation.months.length - 1 ? current : 0;
  return simulation.months
    .slice(from)
    .map(({ month, year, simulatedCumulative }) => ({
      month,
      year,
      balance: simulatedCumulative,
    }));
}

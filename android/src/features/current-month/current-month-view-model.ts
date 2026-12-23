import {
  type BalanceTrajectory,
  type Budget,
  type BudgetLine,
  type BudgetPeriod,
  type BudgetSparse,
  BudgetFormulas,
  calculateBalanceTrajectory,
  checkingPriority,
  type Consumption,
  getBudgetPeriodDates,
  moneyDifference,
  trendBalance,
  type Transaction,
  type TransactionKind,
} from "pulpe-shared";

import type { BudgetDetails } from "@/features/budgets/budget-api";
import type { CheckTarget } from "@/features/budgets/toggle-check-api";

/** Mirrors `BudgetLine.rolloverLine` in `ios/Pulpe/Domain/Models/BudgetLine.swift`. */
const ROLLOVER_LINE_NAME = "Report du mois précédent";
const ROLLOVER_LINE_ID_PREFIX = "rollover-";

/** Same ceiling as the iOS dashboard card: a longer list stops being a to-do. */
const MAX_UNCHECKED_ITEMS = 5;

const MILLISECONDS_PER_DAY = 86_400_000;

/** Mirror of `DesignTokens.Chart.trendPriorDays` on iOS. */
const TREND_PRIOR_DAYS = 7;

/** Order the "à pointer" card lists budget lines in, after the transactions. */
const KIND_ORDER: TransactionKind[] = ["income", "expense", "saving"];

/** The product vocabulary, from `TransactionEnums.swift`. */
export interface DriftLine {
  line: BudgetLine;
  consumption: Consumption;
}

export interface CheckableItem extends CheckTarget {
  /** Unique across both lists — a line and a transaction can share an id. */
  id: string;
  name: string;
  kind: TransactionKind;
  amount: number;
  /** Present when the item is, or belongs to, an envelope with a plan. */
  consumption: Consumption | null;
  /** The forecast a movement is counted in, when it has one. */
  envelopeName: string | null;
  /** Stable data rendered as a localized date or recurrence by the card. */
  subtitle:
    | { kind: "date"; value: string }
    | {
        kind: "recurrence";
        value: BudgetLine["recurrence"];
        spreadGroupId: BudgetLine["spreadGroupId"];
      };
}

export interface SeparatedToPoint {
  accountId: string;
  accountName: string;
  items: CheckableItem[];
}

export interface SavingsSummary {
  totalRealized: number;
  /** Every planned transfer reached its amount. */
  isComplete: boolean;
}

export interface PeriodProgress {
  day: number;
  totalDays: number;
}

/** What has actually been pointed, as against what the month planned. */
export interface RealizedMetrics {
  realizedIncome: number;
  /** Every checked outflow, savings transfers included. */
  realizedExpenses: number;
  /** Checked outflows that are really *dépense* — the planned side's twin. */
  realizedSpending: number;
  realizedSavings: number;
  realizedBalance: number;
  checkedItemsCount: number;
  totalItemsCount: number;
}

/** The trajectory and where it lands if the month keeps its pace. */
export interface TrendedTrajectory extends BalanceTrajectory {
  trend: number;
}

export interface CurrentMonthViewModel {
  metrics: ReturnType<typeof BudgetFormulas.calculateAllMetrics>;
  driftLines: DriftLine[];
  uncheckedCount: number;
  /** The part of `uncheckedCount` that is movements; the rest are forecasts. */
  uncheckedMovementCount: number;
  uncheckedItems: CheckableItem[];
  /** Per separated account, in the server's order; counted in `uncheckedCount` too. */
  separatedToPoint: SeparatedToPoint[];
  savings: SavingsSummary;
  realized: RealizedMetrics;
  periodProgress: PeriodProgress;
  /** Absent while the user is looking at a budget outside its own period. */
  trajectory: TrendedTrajectory | null;
  /**
   * The plan alone, before any movement: what the month set out to keep, read
   * when there is no trajectory to take it from. iOS `plannedRemaining`.
   */
  plannedRemaining: number;
}

export interface CurrentMonthContext {
  now: Date;
  payDayOfMonth?: number | null;
}

/**
 * The budget list comes back as periods only, so matching is a plain lookup —
 * an absent match means the month has no budget yet, not that something failed.
 */
export function selectBudgetIdForPeriod(
  budgets: BudgetSparse[],
  period: BudgetPeriod,
): string | null {
  const match = budgets.find(
    (budget) => budget.month === period.month && budget.year === period.year,
  );
  return match?.id ?? null;
}

/**
 * Prepends the virtual line that shows last month's carry-over, so it reads as
 * an envelope in the lists. Port of `BudgetFormulas.displayBudgetLines`; the
 * aggregates take the rollover as a scalar instead and must not be given this
 * list, or they would count it twice.
 */
export function withRolloverLine(
  budget: Budget,
  budgetLines: BudgetLine[],
): BudgetLine[] {
  const rollover = budget.rollover ?? 0;
  if (rollover === 0) return budgetLines;

  const timestamp = new Date().toISOString();
  const rolloverLine: BudgetLine = {
    id: `${ROLLOVER_LINE_ID_PREFIX}${budget.id}`,
    budgetId: budget.id,
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: ROLLOVER_LINE_NAME,
    amount: Math.abs(rollover),
    kind: rollover >= 0 ? "income" : "expense",
    recurrence: "one_off",
    isManuallyAdjusted: false,
    checkedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
    isRollover: true,
    rolloverSourceBudgetId: budget.previousBudgetId ?? undefined,
  };

  return [rolloverLine, ...budgetLines];
}

export function buildCurrentMonthViewModel(
  {
    budget,
    budgetLines,
    transactions,
    checkingDays,
    history,
    separatedAccounts,
  }: BudgetDetails,
  { now, payDayOfMonth }: CurrentMonthContext,
): CurrentMonthViewModel {
  const metrics = BudgetFormulas.calculateAllMetrics(
    budgetLines,
    transactions,
    budget.rollover ?? 0,
  );
  const driftLines = selectDriftLines(budgetLines, transactions);
  const periodProgress = measurePeriodProgress(budget, now, payDayOfMonth);
  const separatedToPoint = separatedAccounts
    .map((section) => ({
      accountId: section.accountId,
      accountName: section.accountName,
      items: selectUncheckedItems(
        section.budgetLines,
        section.transactions,
        checkingDays,
        periodProgress.day,
        Infinity,
      ),
    }))
    .filter(({ items }) => items.length > 0);
  const trajectory = calculateBalanceTrajectory({
    budgetLines,
    transactions,
    budget,
    payDayOfMonth,
    referenceDate: now,
  });

  return {
    metrics,
    driftLines,
    uncheckedCount:
      countUnchecked(budgetLines, transactions) +
      separatedToPoint.reduce((sum, { items }) => sum + items.length, 0),
    uncheckedMovementCount:
      transactions.filter(isUnchecked).length +
      separatedToPoint.reduce(
        (sum, { items }) =>
          sum + items.filter((item) => item.source === "transaction").length,
        0,
      ),
    uncheckedItems: selectUncheckedItems(
      budgetLines,
      transactions,
      checkingDays,
      periodProgress.day,
    ),
    separatedToPoint,
    savings: summarizeSavings(budgetLines, transactions),
    realized: summarizeRealized(
      withRolloverLine(budget, budgetLines),
      transactions,
      budget.rollover ?? 0,
    ),
    periodProgress,
    plannedRemaining: BudgetFormulas.calculateAllMetrics(
      budgetLines,
      [],
      budget.rollover ?? 0,
    ).remaining,
    trajectory: trajectory && {
      ...trajectory,
      trend: trendBalance(trajectory, TREND_PRIOR_DAYS, history),
    },
  };
}

/**
 * The display list carries the always-checked rollover row, so the lists and
 * the counts see it — the flows do not: `pulpe-shared` skips it, and the report
 * reaches the balance through the scalar instead. Counting it as a pointed
 * income (or expense) would put the carry-over in "Pointé", where it is not
 * money that moved this month.
 */
function summarizeRealized(
  displayLines: BudgetLine[],
  transactions: Transaction[],
  rollover: number,
): RealizedMetrics {
  const realizedIncome = BudgetFormulas.calculateRealizedIncome(
    displayLines,
    transactions,
  );
  const realizedExpenses = BudgetFormulas.calculateRealizedExpenses(
    displayLines,
    transactions,
  );
  const realizedSavings = realizedSavingsOf(displayLines, transactions);

  return {
    realizedIncome,
    realizedExpenses,
    realizedSpending: realizedExpenses - realizedSavings,
    realizedSavings,
    realizedBalance: BudgetFormulas.calculateRealizedBalance(
      displayLines,
      transactions,
      rollover,
    ),
    checkedItemsCount:
      displayLines.filter((line) => !isUnchecked(line)).length +
      transactions.filter((transaction) => !isUnchecked(transaction)).length,
    totalItemsCount: displayLines.length + transactions.length,
  };
}

/**
 * Envelopes consumed past their plan, worst first. The test is `available < 0`
 * rather than `percentage > 100` so a zero-amount envelope with spending on it
 * counts too — dividing by its plan would report 0 %.
 */
function selectDriftLines(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
): DriftLine[] {
  return budgetLines
    .filter((line) => line.kind === "expense" && line.isRollover !== true)
    .map((line) => ({
      line,
      consumption: BudgetFormulas.calculateConsumption(line, transactions),
    }))
    .filter((drift) => drift.consumption.available < 0)
    .sort((a, b) => a.consumption.available - b.consumption.available);
}

/**
 * Uncapped, unlike `selectUncheckedItems` — the header states how much is left
 * to do, and a count that stopped at five would understate it. A count and not
 * a sum: mixing an expected salary with an expected rent under one total reads
 * as a number the user could act on, and it is not one.
 */
function countUnchecked(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
): number {
  const uncheckedTransactions = transactions.filter(isUnchecked).length;
  const uncheckedLines = budgetLines.filter(
    (line) => isUnchecked(line) && isPointableLine(line),
  ).length;
  return uncheckedTransactions + uncheckedLines;
}

/**
 * Free transactions first, then allocated ones, then the forecasts — what the
 * user actually spent outranks what they planned to.
 */
function selectUncheckedItems(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
  days: Record<string, number> = {},
  today: number,
  limit = MAX_UNCHECKED_ITEMS,
): CheckableItem[] {
  const unchecked = transactions.filter(isUnchecked);
  const linesById = new Map(budgetLines.map((line) => [line.id, line]));

  const freeTransactions = unchecked
    .filter((transaction) => transaction.budgetLineId === null)
    .sort(byTransactionDateDesc)
    .map((transaction) => toCheckableItem(transaction, null, null));

  const allocatedTransactions = unchecked
    .filter((transaction) => transaction.budgetLineId !== null)
    .sort(byTransactionDateDesc)
    .map((transaction) => {
      const line = linesById.get(transaction.budgetLineId as string);
      return toCheckableItem(
        transaction,
        line ? BudgetFormulas.calculateConsumption(line, transactions) : null,
        line?.name ?? null,
      );
    });

  const uncheckedLines = orderForChecking(
    budgetLines.filter((line) => isUnchecked(line) && isPointableLine(line)),
    days,
    today,
  ).map((line) => ({
    id: `bl-${line.id}`,
    source: "budgetLine" as const,
    sourceId: line.id,
    name: line.name,
    kind: line.kind,
    amount: line.amount,
    consumption: BudgetFormulas.calculateConsumption(line, transactions),
    envelopeName: null,
    subtitle: {
      kind: "recurrence" as const,
      value: line.recurrence,
      spreadGroupId: line.spreadGroupId,
    },
  }));

  return [
    ...freeTransactions,
    ...allocatedTransactions,
    ...uncheckedLines,
  ].slice(0, limit);
}

/**
 * Forecasts in the order they are likely to be pointed: the days the user has
 * learned to point them on first, then income before outflows, newest first.
 */
export function orderForChecking(
  lines: BudgetLine[],
  days: Record<string, number> = {},
  today: number,
): BudgetLine[] {
  return [...lines].sort(
    (a, b) =>
      checkingPriority(days[a.id], today) -
        checkingPriority(days[b.id], today) || byKindThenNewest(a, b),
  );
}

function summarizeSavings(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
): SavingsSummary {
  const savingLines = budgetLines.filter(
    (line) => line.kind === "saving" && line.isRollover !== true,
  );
  const totalPlanned = savingLines.reduce((sum, line) => sum + line.amount, 0);
  const totalRealized = realizedSavingsOf(budgetLines, transactions);

  return {
    totalRealized,
    // One by one: neither a free saving nor more put into one goal makes the
    // transfer another still waits for.
    isComplete:
      totalPlanned > 0 &&
      savingLines.every(
        (line) =>
          moneyDifference(
            BudgetFormulas.calculateRealizedSavings([line], transactions),
            line.amount,
          ) >= 0,
      ),
  };
}

function measurePeriodProgress(
  budget: Budget,
  now: Date,
  payDayOfMonth?: number | null,
): PeriodProgress {
  const { startDate, endDate } = getBudgetPeriodDates(
    budget.month,
    budget.year,
    payDayOfMonth,
  );
  const totalDays = Math.max(countDaysBetween(startDate, endDate) + 1, 1);
  const day = countDaysBetween(startDate, now) + 1;

  return { day: Math.min(Math.max(day, 1), totalDays), totalDays };
}

/**
 * Rounded rather than truncated: a period that crosses a daylight-saving change
 * spans 23 or 25 hours on one of its days, and flooring would lose it.
 */
export function countDaysBetween(from: Date, to: Date): number {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) /
      MILLISECONDS_PER_DAY,
  );
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** A prévision the user points: not the carry-over, nor a savings withdrawal. */
export function isPointableLine(
  line: Pick<BudgetLine, "isRollover" | "sourceSavingsGoalId">,
): boolean {
  return line.isRollover !== true && line.sourceSavingsGoalId == null;
}

function isUnchecked(item: { checkedAt: string | null }): boolean {
  return item.checkedAt === null;
}

function toCheckableItem(
  transaction: Transaction,
  consumption: Consumption | null,
  envelopeName: string | null,
): CheckableItem {
  return {
    id: `tx-${transaction.id}`,
    source: "transaction",
    sourceId: transaction.id,
    name: transaction.name,
    kind: transaction.kind,
    amount: transaction.amount,
    consumption,
    envelopeName,
    subtitle: { kind: "date", value: transaction.transactionDate },
  };
}

function byTransactionDateDesc(a: Transaction, b: Transaction): number {
  return b.transactionDate.localeCompare(a.transactionDate);
}

function byKindThenNewest(a: BudgetLine, b: BudgetLine): number {
  const kindDelta = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind);
  return kindDelta !== 0 ? kindDelta : b.createdAt.localeCompare(a.createdAt);
}

/** The shared formula reads the prévisions alone: a pointed saving without one adds to it. */
function realizedSavingsOf(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
): number {
  return transactions
    .filter(
      (transaction) =>
        transaction.kind === "saving" &&
        !transaction.budgetLineId &&
        !isUnchecked(transaction),
    )
    .reduce(
      (sum, transaction) => sum + transaction.amount,
      BudgetFormulas.calculateRealizedSavings(budgetLines, transactions),
    );
}

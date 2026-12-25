import {
  BudgetFormulas,
  type BudgetLine,
  type Transaction,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import type { TranslateOptions } from "i18n-js";

import { formatAmount } from "@/core/ui/amount-format";

import { toCents } from "./balance-scrub";

type Translate = (key: string, options?: TranslateOptions) => string;

export interface CalculationRow {
  title: string;
  caption?: string;
  /** The line's contribution to the disponible: positive in, negative out. */
  amount: number;
}

/**
 * « Le calcul » in words: the formula of the disponible, line by line. Every
 * figure is a `calculateAllMetrics` output on a slice of the month, so the
 * lines add up to `metrics.remaining` by construction. Port of
 * `CalculationPresentation.rows` in Swift.
 */
export function calculationRows(
  t: Translate,
  {
    budgetLines,
    transactions,
    rollover,
    reportTitle,
  }: {
    budgetLines: BudgetLine[];
    transactions: Transaction[];
    rollover: number;
    reportTitle: string;
  },
): CalculationRow[] {
  const lines = budgetLines.filter((line) => line.isRollover !== true);
  const allocated = transactions.filter((tx) => tx.budgetLineId != null);
  const free = BudgetFormulas.calculateAllMetrics(
    [],
    transactions.filter((tx) => tx.budgetLineId == null),
  );
  const metrics = (kind: TransactionKind) =>
    BudgetFormulas.calculateAllMetrics(
      lines.filter((line) => line.kind === kind),
      allocated,
    );

  const rows: CalculationRow[] = lines
    .filter((line) => line.kind === "income")
    .map((line) => ({
      title: line.name,
      amount: BudgetFormulas.calculateAllMetrics([line], allocated).totalIncome,
    }));
  if (free.totalIncome !== 0) {
    rows.push({
      title: t("home.movements.filter.unplanned"),
      caption: t("home.calculation.incomeUnplanned"),
      amount: free.totalIncome,
    });
  }
  if (rollover !== 0) rows.push({ title: reportTitle, amount: rollover });
  rows.push({
    title: t("home.calculation.expenses"),
    caption: t("home.calculation.expensesCaption"),
    amount: -metrics("expense").totalExpenses,
  });
  if (free.totalExpenses !== 0) {
    rows.push({
      title: t("home.movements.filter.unplanned"),
      caption: t("home.calculation.expenseUnplanned"),
      amount: -free.totalExpenses,
    });
  }
  rows.push({
    title: t("home.calculation.savings"),
    amount: -metrics("saving").totalSavings,
  });
  return rows;
}

/**
 * What moved the month off its plan, named: the spending and savings
 * prévisions past their plan with how far, largest first, then the spending
 * and savings no prévision covers, largest first. Both lower the disponible
 * the same way. `null` when there is nothing to name. Port of
 * `CalculationPresentation.gapCauses`.
 */
export function gapCauses(
  t: Translate,
  budgetLines: BudgetLine[],
  transactions: Transaction[],
  formatAmount: (value: number) => string,
): string | null {
  const overruns = budgetLines
    .filter((line) => line.kind !== "income" && line.isRollover !== true)
    .map((line) => ({
      name: line.name,
      overrun: -BudgetFormulas.calculateConsumption(line, transactions)
        .available,
    }))
    .filter(({ overrun }) => overrun > 0)
    .sort((a, b) => b.overrun - a.overrun);
  const parts = [
    ...overruns.map(({ name, overrun }) => `${name} +${formatAmount(overrun)}`),
    ...transactions
      .filter((tx) => tx.budgetLineId == null && tx.kind !== "income")
      .sort((a, b) => b.amount - a.amount)
      .map((tx) => `${tx.name} ${formatAmount(tx.amount)}`),
  ];
  return parts.length === 0 ? null : `${listed(t, parts)}.`;
}

/** "a", "a et b", "a, b et c", then "a, b et 3 autres". */
function listed(t: Translate, [first, second, third, ...rest]: string[]) {
  if (second === undefined) return first;
  if (third === undefined) {
    return t("home.calculation.list.two", { first, second });
  }
  if (rest.length === 0) {
    return t("home.calculation.list.three", { first, second, third });
  }
  return t("home.calculation.list.more", {
    first,
    second,
    count: rest.length + 1,
  });
}

/**
 * `+6’200` / `−4’197.50` / `0`: a line of a formula, signed by its own
 * value and written without the unit the figure above already carries. No sign
 * while masked: `+•••` still says which way the line goes.
 */
export function formulaAmount(
  value: number,
  currency: SupportedCurrency,
  areHidden: boolean,
): string {
  const magnitude = formatAmount(Math.abs(value), currency);
  const cents = toCents(value);
  if (areHidden || cents === 0) return magnitude;
  return `${cents > 0 ? "+" : "−"}${magnitude}`;
}

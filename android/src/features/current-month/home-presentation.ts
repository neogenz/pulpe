import type { TranslateOptions } from "i18n-js";
import type {
  BudgetLine,
  Consumption,
  SupportedCurrency,
  Transaction,
  TransactionKind,
} from "pulpe-shared";

import { formatAmount } from "@/core/ui/amount-format";
import { formatRelativeDay } from "@/core/ui/date-format";
import { recurrenceLabel } from "@/core/ui/vocabulary";

import type { PeriodProgress } from "./current-month-view-model";

/**
 * The words of the home and its two pages, kept apart from how they are drawn.
 * Port of `HomeTodoPresentation`, `HomePresentation` and `ToPointPresentation`
 * in Swift.
 */
type Translate = (key: string, options?: TranslateOptions) => string;

/** « Jour 10 sur 31 »: under the month's name, in the bar. */
export function periodCaption(t: Translate, progress: PeriodProgress): string {
  return t("home.periodCaption", {
    day: progress.day,
    total: progress.totalDays,
  });
}

/** « 2 prévisions dépassées »: the overruns, counted. */
export function driftTitle(t: Translate, count: number): string {
  return t("home.todo.drift", { count });
}

/** « Courses, Sorties »: which ones, under the count. */
export function driftNames(names: string[]): string {
  return names.join(", ");
}

/** « Salaire, Loyer et 11 autres prévisions »: what waits on a first month. */
export function startSubtitle(
  t: Translate,
  names: string[],
  total: number,
): string {
  switch (total) {
    case 0:
      return "";
    case 1:
      return names[0] ?? "";
    case 2:
      return t("home.start.pair", { first: names[0], second: names[1] });
    default:
      return t("home.start.many", {
        first: names[0],
        second: names[1],
        count: total - 2,
      });
  }
}

export interface LineFact {
  text: string;
  isOverrun: boolean;
  /** The text prints an amount, so it leaves the row while amounts are hidden. */
  hasAmount: boolean;
}

/**
 * A forecast's one fact: how far past its plan it ran, what is left of it once
 * movements were counted in it, else its rhythm (a saving says so first).
 */
export function lineFact(
  t: Translate,
  line: Pick<BudgetLine, "kind" | "recurrence" | "spreadGroupId">,
  consumption: Consumption,
  currency: SupportedCurrency,
): LineFact {
  if (consumption.available < 0) {
    return {
      text: t("home.toPoint.over", {
        amount: formatAmount(-consumption.available, currency),
      }),
      isOverrun: true,
      hasAmount: true,
    };
  }
  if (consumption.allocated > 0) {
    return {
      text: t("home.toPoint.left", {
        amount: formatAmount(consumption.available, currency),
      }),
      isOverrun: false,
      hasAmount: true,
    };
  }
  const rhythm =
    line.spreadGroupId == null
      ? recurrenceLabel(t, line.recurrence)
      : t("budgets.detail.spread");
  return {
    text:
      line.kind === "saving" ? t("home.toPoint.saving", { rhythm }) : rhythm,
    isOverrun: false,
    hasAmount: false,
  };
}

/** Where a movement was counted: its forecast, else « Imprévu ». */
export function movementPlace(
  t: Translate,
  kind: TransactionKind,
  lineName: string | undefined,
): string {
  if (lineName !== undefined) return lineName;
  return t(
    kind === "saving"
      ? "home.movements.saving"
      : "budgets.detail.row.unplanned",
  );
}

/**
 * « Courses à l'instant », « Imprévu · aujourd'hui », « Sorties · 31 oct. ».
 * Unlike the home's list, an unallocated saving reads « Imprévu » here too,
 * and the tick already says « pointé ».
 */
export function toPointMovementFact(
  t: Translate,
  locale: string,
  transaction: Transaction,
  lineName: string | undefined,
  isPointedNow: boolean,
  now: Date,
): string {
  const place = lineName ?? t("budgets.detail.row.unplanned");
  if (isPointedNow) return `${place} ${t("home.toPoint.pointedNow")}`;
  const day = formatRelativeDay(
    new Date(transaction.transactionDate),
    now,
    locale,
    "short",
  );
  return `${place} · ${day}`;
}

/** Just pointed from the page and still pointed: an undo ends the « à l'instant ». */
export function isPointedNow(
  pointedHere: ReadonlySet<string>,
  id: string,
  isChecked: boolean,
): boolean {
  return pointedHere.has(id) && isChecked;
}

export type MovementsFilter = "all" | "unpointed" | "unplanned";

export const MOVEMENTS_FILTERS: MovementsFilter[] = [
  "all",
  "unpointed",
  "unplanned",
];

function keeps(filter: MovementsFilter, transaction: Transaction): boolean {
  switch (filter) {
    case "all":
      return true;
    case "unpointed":
      return transaction.checkedAt === null;
    case "unplanned":
      return transaction.budgetLineId === null;
  }
}

export function countMovements(
  filter: MovementsFilter,
  transactions: Transaction[],
): number {
  return transactions.filter((transaction) => keeps(filter, transaction))
    .length;
}

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * What survives the chip and the search. The search reads the movement's own
 * name and the name of its forecast, ignoring case and accents.
 */
export function filterMovements(
  filter: MovementsFilter,
  query: string,
  transactions: Transaction[],
  lineNames: ReadonlyMap<string, string>,
): Transaction[] {
  const needle = fold(query.trim());
  return transactions.filter((transaction) => {
    if (!keeps(filter, transaction)) return false;
    if (needle === "") return true;
    const lineName =
      transaction.budgetLineId === null
        ? ""
        : (lineNames.get(transaction.budgetLineId) ?? "");
    return fold(`${transaction.name}\n${lineName}`).includes(needle);
  });
}

import {
  availableAfterNote,
  bankBreakdown,
  chosenUncheckedMovements,
  type Asset,
  type BudgetLine,
  type ComparisonScreen,
  type EarlierSeparatedMonth,
  comparisonScreen,
  CURRENCY_METADATA,
  gapClosedByChecks,
  gapMatchingAccounts,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  hasCents,
  isSalaryMaybeEarly,
  type MatchedBreakdown,
  matchedBreakdown,
  moneyDifference,
  periodFromIndex,
  periodIndex,
  rankedPointingCandidates,
  type ReconciliationVerdict,
  type SeparatedAccountMovements,
  type SeparatedDeduction,
  type SupportedCurrency,
  type Transaction,
  type TransactionCreate,
  type TransactionKind,
} from "pulpe-shared";

import { countDaysBetween, isPointableLine } from "./current-month-view-model";

/** Never a saving: the gap came in or went out, it was not set aside. */
export type ReconciliationAdjustment = Exclude<
  ReconciliationVerdict,
  { kind: "upToDate" }
>;

/**
 * One checked, free entry on the budget the reconciliation was opened on.
 * Stamped now on both sides: the adjustment is a fact of today, already seen.
 */
export function buildAdjustmentPayload(input: {
  budgetId: string;
  name: string;
  adjustment: ReconciliationAdjustment;
  now: Date;
}): TransactionCreate {
  const stamp = input.now.toISOString();
  return {
    budgetId: input.budgetId,
    name: input.name.trim(),
    amount: input.adjustment.amount,
    kind: input.adjustment.kind,
    transactionDate: stamp,
    checkedAt: stamp,
  };
}

/**
 * The sample figures are the story, not the user's data: « Masquer les
 * montants » leaves them be, so they skip the masking formatter and keep its
 * digits and separators (`890` / `3.80` in CHF, `3,80` in EUR).
 */
export function plain(value: number, currency: SupportedCurrency): string {
  const digits = hasCents(value) ? 2 : 0;
  return new Intl.NumberFormat(CURRENCY_METADATA[currency].numberLocale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** An unchecked item of this month whose check moves the compared figure. */
export interface SuggestionRow {
  source: "transaction" | "budgetLine";
  id: string;
  name: string;
  amount: number;
  /** Its money kind, whatever the source: a saving asks for its own words (spec §4.2). */
  kind: TransactionKind;
  /** The movement's date, for a movement. */
  date: string | null;
  /** Checking it alone leaves no gap, and its amount is the gap itself (spec §4.2). */
  settles: boolean;
  /** The earlier month it belongs to, for a separated account's row of a month before; `null` for this month's. */
  earlier: { month: number; year: number; showsYear: boolean } | null;
}

export interface Comparison {
  /** « À la banque »: the typed total. */
  onAccounts: number;
  /** One per chosen separated account; empty keeps « Sur tes comptes ». */
  deductions: readonly SeparatedDeduction[];
  /** « Pour ton budget »: the typed total minus the chosen accounts' values. */
  forBudget: number;
  compared: number;
  /** The figure before the first check of this comparison, once a check moved it. */
  comparedBefore: number | null;
  /** The month's realized balance, the Accueil's « Solde pointé », shown as Pulpe's figure. */
  realized: number;
  /** The realized balance at the first check, once a check of this month moved it: struck through. */
  realizedBefore: number | null;
  /** How much nearer zero the checks brought the gap: one that widens it finds nothing. */
  found: number;
  gap: number;
  screen: ComparisonScreen;
  suggestions: SuggestionRow[];
  /** The separated accounts not chosen that are worth the gap: their money may still be in the bank balance (PUL-388). */
  gapMatches: Asset[];
  /** Left on the « À pointer » page beyond the suggestions. */
  othersCount: number;
  note: { before: number; after: number };
  matched: MatchedBreakdown;
  /** The day of the month the next period starts: « Reviens comparer le 25 ». */
  nextPayDay: number;
}

/** Step 2's numbers and screen, from the shared rules (spec.md §4). `ReconcileCompareStep` on the web. */
export function buildComparison(input: {
  onAccountsCents: number;
  realizedBalance: number;
  /** « Disponible à dépenser » of the month. */
  available: number;
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  /** The separated accounts chosen for this comparison, as read now. */
  chosen: Asset[];
  /** Every separated account's movements of the month. */
  separatedAccounts: SeparatedAccountMovements[];
  /** The separated accounts « Choisir » offers, chosen or not; none by default. */
  offered?: Asset[];
  /** What the chosen accounts still have to point in the months before the one compared. */
  earlier?: {
    months: readonly EarlierSeparatedMonth[];
    period: { month: number; year: number };
  };
  currency: SupportedCurrency;
  comparedBefore: number | null;
  realizedBefore: number | null;
  isDismissed: boolean;
  payDayOfMonth: number | null;
  today: Date;
}): Comparison {
  const { budgetLines, transactions } = input;
  const { chosen } = input;
  const earlierMonths = input.earlier?.months ?? [];
  const separatedAccounts = [
    ...input.separatedAccounts,
    ...earlierMonths.flatMap((month) => month.separatedAccounts),
  ];
  // The month of each earlier row, by id: a budget line and a movement never share one.
  const monthOf = new Map(
    earlierMonths.flatMap(({ month, year, separatedAccounts: sections }) =>
      sections.flatMap((section) =>
        [...section.budgetLines, ...section.transactions].map(
          ({ id }) => [id, { month, year }] as const,
        ),
      ),
    ),
  );
  // Pulpe's side is the « Solde pointé » plus what the chosen accounts hold.
  const breakdown = bankBreakdown({
    totalCents: input.onAccountsCents,
    realizedBalance: input.realizedBalance,
    chosen,
  });
  const { bank: onAccounts, compared, gap } = breakdown;
  const comparedBefore =
    input.comparedBefore === compared ? null : input.comparedBefore;
  const separatedLines = separatedAccounts.flatMap((s) => s.budgetLines);
  const separatedTransactions = separatedAccounts.flatMap(
    (s) => s.transactions,
  );
  // Nothing chosen: today's ranking, no separated candidate at all.
  const separated =
    chosen.length > 0
      ? {
          accounts: chosen,
          budgetLines: separatedLines,
          transactions: separatedTransactions,
          baseCurrency: input.currency,
          now: input.today.toISOString(),
        }
      : undefined;
  const suggestions = rankedPointingCandidates(
    gap,
    budgetLines,
    transactions,
    separated,
  ).flatMap(({ source, id, remainingGap }): SuggestionRow[] => {
    const item =
      source === "budgetLine"
        ? [...budgetLines, ...separatedLines].find((line) => line.id === id)
        : [...transactions, ...separatedTransactions].find(
            (transaction) => transaction.id === id,
          );
    if (item === undefined) return [];
    const earlierMonth = monthOf.get(id);
    return [
      {
        source,
        id,
        name: item.name,
        amount: item.amount,
        kind: item.kind,
        date: "transactionDate" in item ? item.transactionDate : null,
        // A 120 movement under a checked 100 prévision closes a 20 gap: ranked first, never highlighted.
        settles:
          remainingGap === 0 &&
          moneyDifference(item.amount, Math.abs(gap)) === 0,
        earlier: earlierMonth
          ? {
              ...earlierMonth,
              showsYear: earlierMonth.year !== input.earlier?.period.year,
            }
          : null,
      },
    ];
  });
  // What the « À pointer » page lists: this month's unchecked movements and prévisions, savings withdrawals aside. Earlier months are not on that page.
  const chosenUnchecked =
    separated &&
    chosenUncheckedMovements({
      ...separated,
      budgetLines: input.separatedAccounts.flatMap((s) => s.budgetLines),
      transactions: input.separatedAccounts.flatMap((s) => s.transactions),
    });
  const toCheckCount =
    [...transactions, ...(chosenUnchecked?.transactions ?? [])].filter(
      (transaction) => transaction.checkedAt === null,
    ).length +
    [...budgetLines, ...(chosenUnchecked?.budgetLines ?? [])].filter(
      (line) => line.checkedAt === null && isPointableLine(line),
    ).length;

  // The next period's own start, not the day after this one's end: with a pay
  // day of 31, February ends on the 28th in one helper and March starts on it.
  const { payDayOfMonth, today } = input;
  const current = getBudgetPeriodForDate(today, payDayOfMonth);
  const startOf = (offset: number) => {
    const { month, year } = periodFromIndex(periodIndex(current) + offset);
    return getBudgetPeriodDates(month, year, payDayOfMonth).startDate;
  };
  // On pay day itself the next period starts today: wait for the one after.
  const following = startOf(1);
  const nextStart =
    countDaysBetween(today, following) > 0 ? following : startOf(2);

  return {
    onAccounts,
    deductions: breakdown.deductions,
    forBudget: breakdown.forBudget,
    compared,
    comparedBefore,
    realized: input.realizedBalance,
    // Checked then unchecked back to the start: nothing struck through.
    realizedBefore:
      input.realizedBefore === null ||
      moneyDifference(input.realizedBefore, input.realizedBalance) === 0
        ? null
        : input.realizedBefore,
    found:
      comparedBefore === null
        ? 0
        : gapClosedByChecks({ onAccounts, comparedBefore, compared }),
    gap,
    screen: comparisonScreen({
      gap,
      candidateCount: suggestions.length,
      dismissed: input.isDismissed,
      salaryMaybeEarly: isSalaryMaybeEarly({
        gap,
        payDayOfMonth,
        // Today counted: the 23rd with the next period on the 25th leaves 2 days.
        daysUntilNextPeriod: countDaysBetween(today, nextStart),
      }),
    }),
    suggestions,
    gapMatches: gapMatchingAccounts(
      gap,
      input.offered ?? [],
      chosen.map(({ id }) => id),
    ),
    othersCount:
      toCheckCount -
      suggestions.filter(({ earlier }) => earlier === null).length,
    note: availableAfterNote(input.available, gap),
    matched: matchedBreakdown({
      available: input.available,
      compared: input.realizedBalance,
    }),
    nextPayDay: nextStart.getDate(),
  };
}

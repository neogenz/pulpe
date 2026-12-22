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

const OR_WORD = { fr: "ou", en: "or", de: "oder", it: "o" } as const;

/** « A, B ou C »: the names of the language's disjunctive list, as `Intl.ListFormat` would, which Hermes does not ship. */
export function joinDisjunctive(
  names: readonly string[],
  locale: string,
): string {
  const word =
    OR_WORD[locale.slice(0, 2) as keyof typeof OR_WORD] ?? OR_WORD.en;
  if (names.length <= 1) return names.join("");
  const head = names.slice(0, -1).join(", ");
  // English writes a comma before « or » once there are three names.
  const comma = locale.startsWith("en") && names.length > 2 ? "," : "";
  return `${head}${comma} ${word} ${names.at(-1)}`;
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
  /** Its real state: a row tapped in this comparison stays listed, checked or not. */
  isChecked: boolean;
}

/** A row tapped in this comparison, with the place it held at its first tap. */
export interface TouchedRow {
  row: SuggestionRow;
  index: number;
  /** The last write that went through: what an earlier month's row, which the page no longer lists once checked, reads. */
  isChecked: boolean;
}

/**
 * The ranked rows where each touched row keeps its place and the others fill
 * the remaining ones in their order, without duplicates.
 */
export function suggestionList(
  ranked: readonly SuggestionRow[],
  touched: readonly { row: SuggestionRow; index: number }[],
): SuggestionRow[] {
  const touchedIds = new Set(touched.map(({ row }) => row.id));
  const fill = ranked.filter(({ id }) => !touchedIds.has(id));
  const placed = [...touched].sort((a, b) => a.index - b.index);
  const list: SuggestionRow[] = [];
  while (placed.length > 0 || fill.length > 0) {
    if (placed[0] && (placed[0].index <= list.length || fill.length === 0)) {
      list.push((placed.shift() as (typeof placed)[number]).row);
    } else {
      list.push(fill.shift() as SuggestionRow);
    }
  }
  return list;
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
  /** A saving among the ranked and tapped rows: the others « Voir les autres » adds never change the wording. */
  hasSaving: boolean;
  /** The separated accounts not chosen that are worth the gap: their money may still be in the bank balance (PUL-388). */
  gapMatches: Asset[];
  /** The other items to point, not listed yet: « Voir les N autres à pointer ». */
  others: SuggestionRow[];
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
  /** The rows tapped in this comparison, in the order they were first tapped. */
  touched?: readonly TouchedRow[];
  /** A row was checked or unchecked: only a button leaves the list from then on. */
  onList?: boolean;
  /** « Voir les autres » was tapped: the other items to point join the list. */
  showOthers?: boolean;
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
  const ranked = rankedPointingCandidates(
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
        isChecked: false,
      },
    ];
  });
  // An item of the loaded month reads its real state; an earlier month's keeps its last write.
  const liveItems = [
    ...budgetLines,
    ...transactions,
    ...separatedLines,
    ...separatedTransactions,
  ];
  const touchedRows = (input.touched ?? []).map((entry) => {
    const live =
      entry.row.earlier === null
        ? liveItems.find((item) => item.id === entry.row.id)
        : undefined;
    return {
      index: entry.index,
      row: {
        ...entry.row,
        isChecked: live ? live.checkedAt !== null : entry.isChecked,
      },
    };
  });
  const listed = suggestionList(ranked, touchedRows);
  // The month's other unchecked items, and the chosen accounts' ones, minus the rows listed. Earlier months are not part of them.
  const chosenUnchecked =
    separated &&
    chosenUncheckedMovements({
      ...separated,
      budgetLines: input.separatedAccounts.flatMap((s) => s.budgetLines),
      transactions: input.separatedAccounts.flatMap((s) => s.transactions),
    });
  const listedIds = new Set(listed.map(({ id }) => id));
  const othersToPoint: SuggestionRow[] = [
    ...[...budgetLines, ...(chosenUnchecked?.budgetLines ?? [])]
      .filter((line) => line.checkedAt === null && isPointableLine(line))
      .map((line) => otherRow("budgetLine", line)),
    ...[...transactions, ...(chosenUnchecked?.transactions ?? [])]
      .filter((transaction) => transaction.checkedAt === null)
      .map((transaction) => otherRow("transaction", transaction)),
  ].filter(({ id }) => !listedIds.has(id));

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
      candidateCount: listed.filter(({ isChecked }) => !isChecked).length,
      dismissed: input.isDismissed,
      onList: input.onList,
      salaryMaybeEarly: isSalaryMaybeEarly({
        gap,
        payDayOfMonth,
        // Today counted: the 23rd with the next period on the 25th leaves 2 days.
        daysUntilNextPeriod: countDaysBetween(today, nextStart),
      }),
    }),
    suggestions: input.showOthers
      ? suggestionList([...ranked, ...othersToPoint], touchedRows)
      : listed,
    hasSaving: listed.some(({ kind }) => kind === "saving"),
    gapMatches: gapMatchingAccounts(
      gap,
      input.offered ?? [],
      chosen.map(({ id }) => id),
    ),
    others: input.showOthers ? [] : othersToPoint,
    othersCount: input.showOthers ? 0 : othersToPoint.length,
    note: availableAfterNote(input.available, gap),
    matched: matchedBreakdown({
      available: input.available,
      compared: input.realizedBalance,
    }),
    nextPayDay: nextStart.getDate(),
  };
}

function otherRow(
  source: SuggestionRow["source"],
  item: BudgetLine | Transaction,
): SuggestionRow {
  return {
    source,
    id: item.id,
    name: item.name,
    amount: item.amount,
    kind: item.kind,
    date: "transactionDate" in item ? item.transactionDate : null,
    settles: false,
    earlier: null,
    isChecked: false,
  };
}

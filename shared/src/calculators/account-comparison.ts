/**
 * @fileoverview Step 2 of « Comparer avec mes comptes »: the numbers, the
 * suggestions and the screen, from the rules of `account-reconciliation.ts`.
 *
 * SWIFT TWIN: `ReconcileAccountsFlow+Comparison.swift` beside
 * `AccountReconciliation.swift`: a change here is a change there, same commit
 * (see `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import type {
  Asset,
  BudgetLine,
  EarlierSeparatedMonth,
  SeparatedAccountMovements,
  SupportedCurrency,
  Transaction,
  TransactionKind,
} from '../../schemas.js';
import { moneyDifference } from '../money.js';
import {
  availableAfterNote,
  bankBreakdown,
  chosenUncheckedMovements,
  comparisonScreen,
  gapClosedByChecks,
  gapMatchingAccounts,
  isSalaryMaybeEarly,
  matchedBreakdown,
  rankedPointingCandidates,
  type ComparisonScreen,
  type MatchedBreakdown,
  type PointingSource,
  type SeparatedCandidates,
  type SeparatedDeduction,
} from './account-reconciliation.js';
import {
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  periodFromIndex,
  periodIndex,
  type BudgetPeriod,
} from './budget-period.js';
import { daysBetween } from '../calendar-days.js';

/** An item whose check moves the compared figure: a movement or a prévision. */
export interface SuggestionRow {
  source: PointingSource;
  id: string;
  name: string;
  amount: number;
  /** Its money kind, whatever the source: a saving asks for its own words (spec §4.2). */
  kind: TransactionKind;
  /** The movement's date; `null` for a prévision. */
  date: string | null;
  /** Checking it alone leaves no gap, and its amount is the gap itself (spec §4.2). */
  settles: boolean;
  /** The earlier month a separated account's row belongs to; `null` for the compared month. */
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
 * The ranked rows, where each touched row keeps its place and the others fill
 * the remaining ones in their order, without duplicates.
 */
export function suggestionList(
  ranked: readonly SuggestionRow[],
  touched: readonly Pick<TouchedRow, 'row' | 'index'>[],
): SuggestionRow[] {
  const touchedIds = new Set(touched.map(({ row }) => row.id));
  const fill = ranked.filter(({ id }) => !touchedIds.has(id));
  const list: SuggestionRow[] = [];
  for (const { row, index } of [...touched].sort((a, b) => a.index - b.index)) {
    list.push(...fill.splice(0, Math.max(0, index - list.length)), row);
  }
  return [...list, ...fill];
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

export interface PointableItems {
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
}

export interface ComparisonInput {
  readonly onAccountsCents: number;
  readonly realizedBalance: number;
  /** « Disponible à dépenser » of the month. */
  readonly available: number;
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
  /** The separated accounts chosen for this comparison, as read now. */
  readonly chosen: readonly Asset[];
  /** Every separated account's movements of the month; only the chosen ones count. */
  readonly separatedAccounts: readonly SeparatedAccountMovements[];
  /** The separated accounts « Choisir » offers, chosen or not; none by default. */
  readonly offered?: readonly Asset[];
  /** What the chosen accounts still have to point in the months before the one compared. */
  readonly earlier?: {
    readonly months: readonly EarlierSeparatedMonth[];
    readonly period: BudgetPeriod;
  };
  readonly currency: SupportedCurrency;
  readonly comparedBefore: number | null;
  readonly realizedBefore: number | null;
  readonly isDismissed: boolean;
  /** The rows tapped in this comparison, in the order they were first tapped. */
  readonly touched?: readonly TouchedRow[];
  /** A row was checked or unchecked: only a button leaves the list from then on. */
  readonly onList?: boolean;
  /** « Voir les autres » was tapped: the other items to point join the list. */
  readonly showOthers?: boolean;
  /**
   * Which items of the month « Voir les autres » offers. The web passes its own
   * rule: it leaves out the movements of a checked prévision, Android lists them.
   */
  readonly othersToPoint?: (items: PointableItems) => PointableItems;
  readonly payDayOfMonth: number | null;
  readonly today: Date;
}

/** A prévision the user points: not the carry-over, nor a savings withdrawal. */
export function isPointableLine(
  line: Pick<BudgetLine, 'isRollover' | 'sourceSavingsGoalId'>,
): boolean {
  return line.isRollover !== true && line.sourceSavingsGoalId == null;
}

const uncheckedItems = ({
  budgetLines,
  transactions,
}: PointableItems): PointableItems => ({
  budgetLines: budgetLines.filter(
    (line) => line.checkedAt === null && isPointableLine(line),
  ),
  transactions: transactions.filter(({ checkedAt }) => checkedAt === null),
});

/** Step 2's numbers and screen, from the shared rules (spec.md §4). */
export function buildComparison(input: ComparisonInput): Comparison {
  const { budgetLines, transactions, chosen, payDayOfMonth, today } = input;
  const earlierMonths = input.earlier?.months ?? [];
  const everySeparated = [
    ...input.separatedAccounts,
    ...earlierMonths.flatMap((month) => month.separatedAccounts),
  ];
  // The month of each earlier row, by id: a budget line and a movement never share one.
  const monthOf = new Map(
    earlierMonths.flatMap(({ month, year, separatedAccounts }) =>
      separatedAccounts.flatMap((section) =>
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
  const separatedLines = everySeparated.flatMap((s) => s.budgetLines);
  const separatedTransactions = everySeparated.flatMap((s) => s.transactions);
  const separated: SeparatedCandidates = {
    accounts: chosen,
    budgetLines: separatedLines,
    transactions: separatedTransactions,
    baseCurrency: input.currency,
    now: today.toISOString(),
  };
  const allLines = [...budgetLines, ...separatedLines];
  const allTransactions = [...transactions, ...separatedTransactions];
  const findItem = ({ source, id }: Pick<SuggestionRow, 'source' | 'id'>) =>
    source === 'budgetLine'
      ? allLines.find((line) => line.id === id)
      : allTransactions.find((transaction) => transaction.id === id);

  const ranked = rankedPointingCandidates(
    gap,
    budgetLines,
    transactions,
    // Nothing chosen: no separated candidate at all.
    chosen.length > 0 ? separated : undefined,
  ).flatMap(({ source, id, remainingGap }): SuggestionRow[] => {
    const item = findItem({ source, id });
    if (item === undefined) return [];
    const earlierMonth = monthOf.get(id);
    return [
      {
        ...toRow(source, item),
        // A 120 movement on a checked 100 prévision closes a 20 gap: ranked
        // first, but not shown as the exact amount.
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
  // An item of the loaded month reads its real state; an earlier month's keeps its last write.
  const touchedRows = (input.touched ?? []).map((entry) => {
    const live = entry.row.earlier === null ? findItem(entry.row) : undefined;
    return {
      index: entry.index,
      row: {
        ...entry.row,
        isChecked: live ? live.checkedAt !== null : entry.isChecked,
      },
    };
  });
  const listed = suggestionList(ranked, touchedRows);

  // The other items of the month and of the chosen accounts. Earlier months are not part of them.
  const chosenUnchecked = chosenUncheckedMovements({
    ...separated,
    budgetLines: input.separatedAccounts.flatMap((s) => s.budgetLines),
    transactions: input.separatedAccounts.flatMap((s) => s.transactions),
  });
  const toPoint = (input.othersToPoint ?? uncheckedItems)({
    budgetLines: [...budgetLines, ...chosenUnchecked.budgetLines],
    transactions: [...transactions, ...chosenUnchecked.transactions],
  });
  const listedIds = new Set(listed.map(({ id }) => id));
  const others = [
    ...toPoint.budgetLines.map((line) => toRow('budgetLine', line)),
    ...toPoint.transactions.map((item) => toRow('transaction', item)),
  ].filter(({ id }) => !listedIds.has(id));

  // The next period's own start, not the day after this one's end: with a pay
  // day of 31, February ends on the 28th in one helper and March starts on it.
  const current = periodIndex(getBudgetPeriodForDate(today, payDayOfMonth));
  const startOf = (index: number) => {
    const { month, year } = periodFromIndex(index);
    return getBudgetPeriodDates(month, year, payDayOfMonth).startDate;
  };
  // On pay day itself the next period starts today: wait for the one after.
  const following = startOf(current + 1);
  const nextStart =
    daysBetween(today, following) > 0 ? following : startOf(current + 2);
  const { realizedBefore } = input;

  return {
    onAccounts,
    deductions: breakdown.deductions,
    forBudget: breakdown.forBudget,
    compared,
    comparedBefore,
    realized: input.realizedBalance,
    // Checked then unchecked back to the start: nothing struck through.
    realizedBefore:
      realizedBefore === null ||
      moneyDifference(realizedBefore, input.realizedBalance) === 0
        ? null
        : realizedBefore,
    found:
      comparedBefore === null
        ? 0
        : gapClosedByChecks({ onAccounts, comparedBefore, compared }),
    gap,
    // The screen reads the ranked and tapped rows only: the others never decide it.
    screen: comparisonScreen({
      gap,
      candidateCount: listed.filter(({ isChecked }) => !isChecked).length,
      dismissed: input.isDismissed,
      onList: input.onList,
      salaryMaybeEarly: isSalaryMaybeEarly({
        gap,
        payDayOfMonth,
        // Today counted: the 23rd with the next period on the 25th leaves 2 days.
        daysUntilNextPeriod: daysBetween(today, nextStart),
      }),
    }),
    suggestions: input.showOthers
      ? suggestionList([...ranked, ...others], touchedRows)
      : listed,
    hasSaving: listed.some(({ kind }) => kind === 'saving'),
    gapMatches: gapMatchingAccounts(
      gap,
      input.offered ?? [],
      chosen.map(({ id }) => id),
    ),
    others: input.showOthers ? [] : others,
    othersCount: input.showOthers ? 0 : others.length,
    note: availableAfterNote(input.available, gap),
    matched: matchedBreakdown({
      available: input.available,
      compared: input.realizedBalance,
    }),
    nextPayDay: nextStart.getDate(),
  };
}

function toRow(
  source: PointingSource,
  item: BudgetLine | Transaction,
): SuggestionRow {
  return {
    source,
    id: item.id,
    name: item.name,
    amount: item.amount,
    kind: item.kind,
    date: 'transactionDate' in item ? item.transactionDate : null,
    settles: false,
    earlier: null,
    isChecked: false,
  };
}

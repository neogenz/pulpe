/**
 * @fileoverview "Rapprocher mes comptes" (PUL-351): the bank balances a user
 * types, held against the checked balance of the loaded month. Runs under the
 * finger — the total and the verdict follow every keystroke — so the web and
 * Android clients import it from here.
 *
 * SWIFT TWIN: `parseAmount`, `totalCents(of:)`, `verdict`, `bankBreakdown`,
 * `gapMatchingAccounts`, `bankBalance`, `rankedPointingCandidates`,
 * `chosenUncheckedMovements` and the screen rules
 * (`comparisonScreen`, `isSalaryMaybeEarly`,
 * `availableAfterNote`, `gapClosedByChecks`, `partlySpentBudgetLines`,
 * `matchedBreakdown`) in
 * `ios/Pulpe/Features/CurrentMonth/Reconciliation/AccountReconciliation.swift`.
 * A change here is a change there, tests and fixtures included, same commit —
 * nothing fails the build when the two diverge (see
 * `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import type {
  Asset,
  BudgetLine,
  SupportedCurrency,
  Transaction,
} from '../../schemas.js';
import { CENTS_PER_UNIT, moneyDifference, toCents, toUnits } from '../money.js';
import { movementSide } from './account-sides.js';
import { BudgetFormulas } from './budget-formulas.js';
import {
  movementEffect,
  type EffectAccount,
  type EffectItem,
} from './movement-effect.js';

// A bank balance as typed: an optional minus (an overdraft), at most nine
// digits of units and two of cents. Anything else is refused rather than read
// as zero — a half-typed "12." or a stray letter must stop the user, not quietly
// shift the total they are about to reconcile against.
const ACCOUNT_AMOUNT_PATTERN = /^(-?)(\d{1,9})(?:[.,](\d{1,2}))?$/;
// Pasted from a banking app, an overdraft often carries the typographic minus.
const TYPOGRAPHIC_MINUS = /−/g;
export type AccountAmount =
  | { readonly status: 'blank' }
  | { readonly status: 'invalid' }
  | { readonly status: 'valid'; readonly cents: number };

/**
 * Integer cents, read from the digits themselves rather than through a float,
 * so `0.1` is exactly ten cents and a sum of accounts never drifts.
 */
export function parseAccountAmount(text: string): AccountAmount {
  const normalized = text.trim().replace(TYPOGRAPHIC_MINUS, '-');
  if (normalized === '') return { status: 'blank' };

  const match = ACCOUNT_AMOUNT_PATTERN.exec(normalized);
  if (!match) return { status: 'invalid' };

  const [, sign, units, decimals = ''] = match;
  const magnitude =
    Number(units) * CENTS_PER_UNIT + Number(decimals.padEnd(2, '0'));
  return { status: 'valid', cents: sign === '-' ? -magnitude : magnitude };
}

/** One of my items of « Mon patrimoine », or a free line typed for this time. */
export type RowAccount =
  | { readonly kind: 'asset'; readonly id: string }
  | { readonly kind: 'free' };

/** One balance typed on the first step, on the « J'ai » or the « Je dois » side. */
export interface AccountRow {
  readonly id: number;
  readonly label: string;
  readonly amountText: string;
  readonly side: Asset['direction'];
  readonly account: RowAccount;
}

export interface RowsSummary {
  /** What I have minus what I owe; `null` until every typed amount reads, so no total is ever partial. */
  readonly totalCents: number | null;
  readonly haveCents: number;
  /** A positive figure: what the « Je dois » rows add up to. */
  readonly oweCents: number;
  readonly hasOwe: boolean;
}

/**
 * Blank rows are skipped — an account added and left empty says nothing — but
 * one unreadable amount withholds the whole total: summing around it would
 * reconcile against a figure the user never typed. A phone's decimal pad has no
 * minus key, so a « Je dois » row counts against me whatever sign was typed; a
 * « J'ai » row keeps its own (an overdraft).
 */
export function summarizeRows(
  rows: readonly Pick<AccountRow, 'amountText' | 'side'>[],
): RowsSummary {
  let haveCents = 0;
  let oweCents = 0;
  let hasAmount = false;
  let isReadable = true;
  for (const { amountText, side } of rows) {
    const amount = parseAccountAmount(amountText);
    if (amount.status === 'invalid') isReadable = false;
    if (amount.status !== 'valid') continue;
    hasAmount = true;
    if (side === 'owe') oweCents += Math.abs(amount.cents);
    else haveCents += amount.cents;
  }
  return {
    totalCents: hasAmount && isReadable ? haveCents - oweCents : null,
    haveCents,
    oweCents,
    hasOwe: rows.some((row) => row.side === 'owe'),
  };
}

export interface AccountLinkPlan {
  /** Accounts picked here that were not followed yet. */
  readonly links: string[];
  /** Followed accounts that no row holds any more. */
  readonly unlinks: string[];
}

/**
 * What finishing a reconciliation writes to « Mon patrimoine »: the accounts I
 * finish with are the ones followed, with no balance. A free row never reaches it.
 */
export function planAccountLinks(
  rows: readonly Pick<AccountRow, 'account'>[],
  followedIds: readonly string[],
): AccountLinkPlan {
  const picked = new Set(
    rows.flatMap(({ account }) =>
      account.kind === 'asset' ? [account.id] : [],
    ),
  );
  return {
    links: [...picked].filter((id) => !followedIds.includes(id)),
    unlinks: followedIds.filter((id) => !picked.has(id)),
  };
}

export function isEmptyPlan(plan: AccountLinkPlan): boolean {
  return plan.links.length + plan.unlinks.length === 0;
}

/**
 * Never a saving: the gap is money the ledger does not know about, which came
 * in or went out — it was not set aside.
 */
export type ReconciliationVerdict =
  | { readonly kind: 'upToDate' }
  | { readonly kind: 'income' | 'expense'; readonly amount: number };

/**
 * Settled in cents on both sides, with no tolerance: one cent apart is a cent
 * the user can still see in their banking app.
 */
export function reconciliationVerdict(
  totalCents: number,
  realizedBalance: number,
): ReconciliationVerdict {
  const gap = moneyDifference(toUnits(totalCents), realizedBalance);
  if (gap === 0) return { kind: 'upToDate' };
  return gap > 0
    ? { kind: 'income', amount: gap }
    : { kind: 'expense', amount: -gap };
}

export interface SeparatedDeduction {
  readonly accountId: string;
  readonly name: string;
  /** The account's `latestValue`; shown negated: « Dont {name} : −value ». */
  readonly value: number;
}

/** Summed in integer cents, returned in units like `reconciliationVerdict`. */
export interface BankBreakdown {
  /** « À la banque »: the typed total. */
  readonly bank: number;
  /** One per chosen account, in the order given. Empty: the step stays as today. */
  readonly deductions: readonly SeparatedDeduction[];
  /** « Pour ton budget » = bank − Σ value. */
  readonly forBudget: number;
  /** Pulpe's side against `bank`: realizedBalance + Σ value. Feeds « trouvés » and the progress bar. */
  readonly compared: number;
  /** forBudget − realizedBalance = bank − compared. */
  readonly gap: number;
}

/**
 * The typed bank total minus the current value of each separated account whose
 * money is on the compared bank account (PUL-391). An overdrawn one is
 * subtracted at its negative value, so « Pour ton budget » goes up.
 */
export function bankBreakdown(input: {
  readonly totalCents: number;
  readonly realizedBalance: number;
  readonly chosen: readonly Pick<Asset, 'id' | 'name' | 'latestValue'>[];
}): BankBreakdown {
  const realizedCents = toCents(input.realizedBalance);
  const chosenCents = input.chosen.reduce(
    (sum, account) => sum + toCents(account.latestValue),
    0,
  );
  const forBudgetCents = input.totalCents - chosenCents;
  return {
    bank: toUnits(input.totalCents),
    deductions: input.chosen.map(({ id, name, latestValue }) => ({
      accountId: id,
      name,
      value: latestValue,
    })),
    forBudget: toUnits(forBudgetCents),
    compared: toUnits(realizedCents + chosenCents),
    gap: toUnits(forBudgetCents - realizedCents),
  };
}

/**
 * The unchecked separated accounts worth exactly the gap, in cents; none when
 * the gap is 0 (PUL-388): the bank balance probably still holds their money.
 */
export function gapMatchingAccounts<
  T extends Pick<Asset, 'id' | 'latestValue'>,
>(gap: number, offered: readonly T[], chosenIds: readonly string[]): T[] {
  const gapCents = toCents(gap);
  if (gapCents === 0) return [];
  return offered.filter(
    (account) =>
      !chosenIds.includes(account.id) &&
      toCents(account.latestValue) === gapCents,
  );
}

/**
 * What the bank shows for a budget account that holds separated money: its
 * value plus theirs (PUL-388), summed in cents.
 */
export function bankBalance(
  account: Pick<Asset, 'latestValue'>,
  held: readonly Pick<Asset, 'latestValue'>[],
): number {
  return toUnits(
    held.reduce(
      (sum, { latestValue }) => sum + toCents(latestValue),
      toCents(account.latestValue),
    ),
  );
}

type FormulaLines = Parameters<
  typeof BudgetFormulas.calculateRealizedBalance
>[0];
type FormulaTransaction = NonNullable<
  Parameters<typeof BudgetFormulas.calculateRealizedBalance>[1]
>[number];

const MAX_POINTING_CANDIDATES = 3;

interface PointingTarget {
  readonly kind: 'transaction' | 'budgetLine';
  readonly id: string;
}

/**
 * What pointing one target moves in the pointed balance, against a balance
 * before pointing computed once for a whole ranking. Measured rather than read
 * from the amount: under a pointée prévision a movement moves it by less, or not
 * at all.
 */
function effectAfterPointing(
  budgetLines: readonly FormulaLines[number][],
  transactions: readonly (FormulaTransaction & { readonly id: string })[],
  balanceBefore: number,
  target: PointingTarget,
): number {
  const checkedAt = new Date(0).toISOString();
  const after = BudgetFormulas.calculateRealizedBalance(
    budgetLines.map((line) =>
      target.kind === 'budgetLine' && line.id === target.id
        ? { ...line, checkedAt }
        : line,
    ),
    transactions.map((t) =>
      target.kind === 'transaction' && t.id === target.id
        ? { ...t, checkedAt }
        : t,
    ),
  );
  // Each balance is rounded to the cent first, then subtracted: the Swift twin does the same.
  return moneyDifference(after, balanceBefore);
}

interface Effect {
  readonly effect: number;
}

/**
 * Keeps the items that leave the gap nearer zero, even past it: 4 600.00 for a
 * 4 570.48 gap leaves 29.52. Closest to settling first (stable
 * on ties), at most three.
 */
function rankByRemainingGap<T extends Effect>(
  gap: number,
  entries: readonly T[],
): (T & { readonly remainingGap: number })[] {
  return entries
    .map((entry) => ({
      ...entry,
      remainingGap: moneyDifference(gap, entry.effect),
    }))
    .filter(({ remainingGap }) => Math.abs(remainingGap) < Math.abs(gap))
    .sort((a, b) => Math.abs(a.remainingGap) - Math.abs(b.remainingGap))
    .slice(0, MAX_POINTING_CANDIDATES);
}

export type PointingSource = 'transaction' | 'budgetLine';

export interface RankedPointingCandidate {
  readonly source: PointingSource;
  readonly id: string;
  readonly remainingGap: number;
}

export interface SeparatedCandidates {
  /** The chosen accounts, as `GET /v1/assets` sends them. */
  readonly accounts: readonly EffectAccount[];
  /** Every separated movement of the month, all `separatedAccounts` sections; the function keeps the chosen accounts' ones. */
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
  readonly baseCurrency: SupportedCurrency;
  readonly now: string;
}

type CandidateLine = FormulaLines[number] & {
  readonly sourceSavingsGoalId?: string | null;
  readonly accountId?: string | null;
  readonly assetId?: string | null;
};
type CandidateTransaction = FormulaTransaction & {
  readonly id: string;
  readonly accountId?: string | null;
};

/**
 * The items not pointed yet that most likely explain the gap: each one,
 * pointed alone, brings the pointed balance nearer the accounts total. An
 * adjustment written instead would count them twice once they are pointed. Two sources of the month only: unchecked budget lines, then
 * unchecked movements; closest to settling first (ties keep that source
 * order), at most three. The budget side offers only the month; a chosen
 * separated account's earlier unchecked movements may be passed in
 * `separated` (PUL-388).
 *
 * With `separated` (PUL-391), Pulpe's side also holds the chosen accounts'
 * values: an item's effect adds what pointing it moves on them, and their own
 * unchecked movements are offered after the budget's. A movement of an
 * account not chosen is never offered.
 */
export function rankedPointingCandidates(
  gap: number,
  budgetLines: readonly CandidateLine[],
  transactions: readonly CandidateTransaction[],
  separated?: SeparatedCandidates,
): RankedPointingCandidate[] {
  if (gap === 0) return [];
  const balanceBefore = BudgetFormulas.calculateRealizedBalance(
    [...budgetLines],
    [...transactions],
  );
  const chosen =
    separated && chosenAccountsMoves(separated, budgetLines, transactions);
  const unchecked = separated && chosenUncheckedMovements(separated);
  const entries = [
    // A planned savings withdrawal is realized by its real income: the API refuses to check it.
    ...budgetLines
      .filter((line) => line.checkedAt == null && !line.sourceSavingsGoalId)
      .map((line) => ({
        source: 'budgetLine' as const,
        id: line.id,
        effect: withValueMove(
          effectAfterPointing(budgetLines, transactions, balanceBefore, {
            kind: 'budgetLine',
            id: line.id,
          }),
          chosen?.lineMove(line) ?? 0,
        ),
      })),
    ...transactions
      .filter((transaction) => transaction.checkedAt == null)
      .map((transaction) => ({
        source: 'transaction' as const,
        id: transaction.id,
        effect: withValueMove(
          effectAfterPointing(budgetLines, transactions, balanceBefore, {
            kind: 'transaction',
            id: transaction.id,
          }),
          chosen?.transactionMove(transaction) ?? 0,
        ),
      })),
    ...(unchecked?.budgetLines ?? [])
      .filter((line) => !line.sourceSavingsGoalId)
      .map((line) => ({
        source: 'budgetLine' as const,
        id: line.id,
        effect: toUnits(chosen?.lineMove(line) ?? 0),
      })),
    ...(unchecked?.transactions ?? []).map((transaction) => ({
      source: 'transaction' as const,
      id: transaction.id,
      effect: toUnits(chosen?.transactionMove(transaction) ?? 0),
    })),
  ];
  return rankByRemainingGap(gap, entries).map(
    ({ source, id, remainingGap }) => ({ source, id, remainingGap }),
  );
}

function selectChosenMovements(
  separated: SeparatedCandidates,
  chosenIds: ReadonlySet<string>,
) {
  const separatedLineAccountIds = new Map(
    separated.budgetLines.map((line) => [line.id, line.accountId ?? null]),
  );
  const isChosen = (movement: {
    accountId?: string | null;
    budgetLineId?: string | null;
  }) =>
    movementSide(movement, chosenIds, separatedLineAccountIds) === 'separated';
  return {
    budgetLines: separated.budgetLines.filter(isChosen),
    transactions: separated.transactions.filter(isChosen),
  };
}

/**
 * The chosen accounts' budget lines and transactions of the month not pointed
 * yet, in their input order: what « autres à cocher » counts and looks up. A
 * movement of an account not chosen is never in it.
 */
export function chosenUncheckedMovements(separated: SeparatedCandidates): {
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
} {
  const { budgetLines, transactions } = selectChosenMovements(
    separated,
    new Set(separated.accounts.map(({ id }) => id)),
  );
  return {
    budgetLines: budgetLines.filter((line) => line.checkedAt == null),
    transactions: transactions.filter(
      (transaction) => transaction.checkedAt == null,
    ),
  };
}

/** The pointed balance's move plus the chosen accounts' move, in cents. */
function withValueMove(balanceMove: number, valueMoveCents: number): number {
  return toUnits(toCents(balanceMove) + valueMoveCents);
}

/**
 * What pointing one item at `now` moves on the chosen accounts' values, in
 * cents, read from `movementEffect`: a budget movement moves them only through
 * its account « d'en face ».
 */
function chosenAccountsMoves(
  separated: SeparatedCandidates,
  budgetLines: readonly CandidateLine[],
  transactions: readonly CandidateTransaction[],
) {
  const chosenIds = new Set(separated.accounts.map(({ id }) => id));
  const { budgetLines: chosenLines, transactions: chosenTransactions } =
    selectChosenMovements(separated, chosenIds);

  const ledgerLines = [...budgetLines, ...chosenLines].map((line) => ({
    ...line,
    checkedAt: line.checkedAt ?? null,
  }));
  const ledger = {
    budgetLines: ledgerLines,
    transactions: [...transactions, ...chosenTransactions].map(
      (transaction) => ({
        ...transaction,
        checkedAt: transaction.checkedAt ?? null,
      }),
    ),
    rollover: 0,
  };
  const lineAssetIds = new Map(
    ledgerLines.map((line) => [line.id, line.assetId ?? null]),
  );

  const move = (item: EffectItem): number => {
    const effect = movementEffect({
      ledger,
      separatedIds: chosenIds,
      accounts: separated.accounts,
      rates: {},
      baseCurrency: separated.baseCurrency,
      before: item,
      after: { ...item, checkedAt: separated.now },
      now: separated.now,
    });
    return (effect?.accounts ?? []).reduce(
      (sum, account) => sum + toCents(account.after) - toCents(account.before),
      0,
    );
  };
  return {
    lineMove: (line: CandidateLine) =>
      move({
        type: 'budgetLine',
        id: line.id,
        kind: line.kind,
        amount: line.amount,
        accountId: line.accountId ?? null,
        assetId: line.assetId ?? null,
        checkedAt: null,
      }),
    transactionMove: (transaction: CandidateTransaction) => {
      const budgetLineId = transaction.budgetLineId ?? null;
      return move({
        type: 'transaction',
        id: transaction.id,
        kind: transaction.kind,
        amount: transaction.amount,
        accountId: transaction.accountId ?? null,
        // Without its prévision's account « d'en face », `movementEffect` would not see it move.
        assetId: budgetLineId && (lineAssetIds.get(budgetLineId) ?? null),
        budgetLineId,
        checkedAt: null,
      });
    },
  };
}

/** In the budget currency. */
const SMALL_GAP_THRESHOLD = 10;
const SALARY_EARLY_DAYS = 5;

/**
 * Money that came in while the next pay day is close: the salary may simply
 * have arrived before Pulpe expected it. A pay day of 1 is the calendar month,
 * which has no "early".
 */
export function isSalaryMaybeEarly(input: {
  readonly gap: number;
  readonly payDayOfMonth: number | null;
  readonly daysUntilNextPeriod: number;
}): boolean {
  return (
    input.gap > 0 &&
    input.payDayOfMonth != null &&
    input.payDayOfMonth !== 1 &&
    input.daysUntilNextPeriod <= SALARY_EARLY_DAYS
  );
}

export type ComparisonScreen =
  | 'matched'
  | 'suggestions'
  | 'salaryEarly'
  | 'smallGap'
  | 'largeGap'
  | 'moreOnAccounts';

/**
 * Which step-2 screen shows; first matching row wins (spec.md §4.3). While the
 * person is on the list (`onList`), checks and unchecks never change the
 * screen: only an explicit button leaves it.
 */
export function comparisonScreen(input: {
  readonly gap: number;
  readonly candidateCount: number;
  readonly dismissed: boolean;
  readonly salaryMaybeEarly: boolean;
  readonly onList?: boolean;
}): ComparisonScreen {
  const { gap } = input;
  if (input.onList) return 'suggestions';
  if (gap === 0) return 'matched';
  if (input.candidateCount > 0 && !input.dismissed) return 'suggestions';
  if (gap > 0 && input.salaryMaybeEarly) return 'salaryEarly';
  if (Math.abs(gap) < SMALL_GAP_THRESHOLD) return 'smallGap';
  return gap < 0 ? 'largeGap' : 'moreOnAccounts';
}

/** « Disponible : avant → après »: the available amount before and after noting the gap. */
export function availableAfterNote(
  available: number,
  gap: number,
): { readonly before: number; readonly after: number } {
  return { before: available, after: moneyDifference(available + gap, 0) };
}

/**
 * « X trouvés »: how much nearer zero the checks of this comparison brought the
 * gap. A check that widens it finds nothing: accounts 1 000, Pulpe 950 then
 * 1 100 moves the gap from 50 to −100, so 0 is found.
 */
export function gapClosedByChecks(input: {
  readonly onAccounts: number;
  readonly comparedBefore: number;
  readonly compared: number;
}): number {
  const before = Math.abs(
    moneyDifference(input.onAccounts, input.comparedBefore),
  );
  const now = Math.abs(moneyDifference(input.onAccounts, input.compared));
  return Math.max(0, moneyDifference(before, now));
}

export interface PartlySpentBudgetLine {
  readonly id: string;
  readonly spent: number;
  readonly left: number;
}

/**
 * Checked expense lines whose allocated movements (checked or not, as the
 * line's consumption counts them) are above 0 and below the line: the rest of
 * the envelope is still there, which is normal (spec.md §4.4).
 */
export function partlySpentBudgetLines(
  budgetLines: readonly (FormulaLines[number] & { readonly id: string })[],
  transactions: readonly FormulaTransaction[],
): PartlySpentBudgetLine[] {
  return budgetLines
    .filter((line) => line.kind === 'expense' && line.checkedAt != null)
    .flatMap((line) => {
      const spent = moneyDifference(
        BudgetFormulas.calculateConsumption(line, [...transactions]).allocated,
        0,
      );
      return spent > 0 && spent < line.amount
        ? [{ id: line.id, spent, left: moneyDifference(line.amount, spent) }]
        : [];
    });
}

export interface MatchedBreakdown {
  /** Signed: below 0 is « Encore prévu », above 0 is « Encore à recevoir », 0 shows no line. */
  readonly stillPlanned: number;
  readonly remaining: number;
}

/** The card under « Pareil des deux côtés » (spec.md §4.4). */
export function matchedBreakdown(input: {
  readonly available: number;
  readonly compared: number;
}): MatchedBreakdown {
  return {
    // Rounded once, after the subtraction, like the Swift twin.
    stillPlanned: moneyDifference(input.available - input.compared, 0),
    remaining: input.available,
  };
}

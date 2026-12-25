import {
  type Asset,
  BudgetFormulas,
  type BudgetLine,
  type EffectItem,
  moneyDifference,
  movementEffect,
  type SeparatedAccountMovements,
  splitBySide,
  type SupportedCurrency,
  type Transaction,
  transferEffect,
  type TransferItem,
} from "pulpe-shared";

export type ImpactTone = "neutral" | "over" | "ok";

/** What an action does to the month's « disponible », before the user validates. */
export interface DisponibleImpact {
  before: number;
  after: number;
  /** after - before, to the centime. */
  delta: number;
  /** `over` when the action lowers it, `ok` when it raises it. */
  tone: ImpactTone;
}

export interface MonthLedger {
  lines: BudgetLine[];
  transactions: Transaction[];
  rollover: number;
  /** The accounts set apart from the budget: their movements never count. */
  separatedIds?: ReadonlySet<string>;
}

const NO_ACCOUNTS: ReadonlySet<string> = new Set();

/** What `GET /budgets/:id/details` holds of a month. */
interface MonthDetails {
  budget: { rollover?: number | null };
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  separatedAccounts: SeparatedAccountMovements[];
}

/** The whole month, both sides, the way `movementEffect` reads it. */
export function monthOf(details: MonthDetails): MonthLedger {
  return {
    lines: [
      ...details.budgetLines,
      ...details.separatedAccounts.flatMap((section) => section.budgetLines),
    ],
    transactions: [
      ...details.transactions,
      ...details.separatedAccounts.flatMap((section) => section.transactions),
    ],
    rollover: details.budget.rollover ?? 0,
    separatedIds: new Set(
      details.separatedAccounts.map((section) => section.accountId),
    ),
  };
}

/** The month without its separated movements: what every budget total reads. */
export function budgetSide({
  lines,
  transactions,
  rollover,
  separatedIds = NO_ACCOUNTS,
}: MonthLedger): MonthLedger {
  const { budget } = splitBySide(lines, transactions, separatedIds);
  return {
    lines: budget.budgetLines,
    transactions: budget.transactions,
    rollover,
  };
}

function remaining(ledger: MonthLedger): number {
  const { lines, transactions, rollover } = budgetSide(ledger);
  return BudgetFormulas.calculateAllMetrics(lines, transactions, rollover)
    .remaining;
}

/** The month as it is, then as it would be: `MovementImpact.between`. */
export function impactBetween(
  before: MonthLedger,
  after: MonthLedger,
): DisponibleImpact {
  const figures = { before: remaining(before), after: remaining(after) };
  const delta = moneyDifference(figures.after, figures.before);
  return {
    ...figures,
    delta,
    tone: delta === 0 ? "neutral" : delta < 0 ? "over" : "ok",
  };
}

/** The same month with one prévision planned at another amount. */
export function replacingAmount(
  ledger: MonthLedger,
  lineId: string,
  amount: number,
): MonthLedger {
  return {
    ...ledger,
    lines: ledger.lines.map((line) =>
      line.id === lineId ? { ...line, amount } : line,
    ),
  };
}

/**
 * The same month without some of its prévisions. Their movements stay, free, on
 * the account the prévision was on: `carry_account_to_freed_transactions`.
 */
export function withoutLines(
  ledger: MonthLedger,
  lineIds: ReadonlySet<string>,
): MonthLedger {
  const removed = new Map(
    ledger.lines
      .filter((line) => lineIds.has(line.id))
      .map((line) => [line.id, line]),
  );
  return {
    ...ledger,
    lines: ledger.lines.filter((line) => !removed.has(line.id)),
    transactions: ledger.transactions.map((transaction) => {
      const line = removed.get(transaction.budgetLineId ?? "");
      return line === undefined
        ? transaction
        : {
            ...transaction,
            budgetLineId: null,
            accountId: line.accountId ?? transaction.accountId,
          };
    }),
  };
}

/** What the announcements know of the accounts: empty with the flag off. */
export interface EffectContext {
  accounts: readonly Asset[];
  rates: Partial<Record<SupportedCurrency, number>>;
  baseCurrency: SupportedCurrency;
  separatedIds: ReadonlySet<string>;
  /** Names by account id, for the sections the flag off still shows. */
  accountNames: ReadonlyMap<string, string>;
}

export const NO_EFFECT_CONTEXT: EffectContext = {
  accounts: [],
  rates: {},
  baseCurrency: "CHF",
  separatedIds: NO_ACCOUNTS,
  accountNames: new Map(),
};

/** One account that moves, in its own currency. */
export interface AccountLine {
  accountId: string;
  name: string;
  direction: Asset["direction"];
  currency: SupportedCurrency;
  before: number;
  after: number;
  /** The entry that already holds a transfer: the line reads « déjà compris ». */
  includedIn?: string;
}

/** The disponible and the accounts a change moves: the one verdict every announcement reads. */
export interface MonthEffect extends DisponibleImpact {
  accounts: AccountLine[];
  /** The change is not checked yet: its account lines wait for the check. */
  onceChecked: boolean;
}

/** `before` replaced by `after`, judged by the shared calculator; `null` when nothing is worth saying. */
export function effectOf(
  ledger: MonthLedger,
  context: EffectContext,
  before: EffectItem | null,
  after: EffectItem | null,
): MonthEffect | null {
  const effect = movementEffect({
    ledger: {
      budgetLines: ledger.lines,
      transactions: ledger.transactions,
      rollover: ledger.rollover,
    },
    separatedIds: new Set([
      ...context.separatedIds,
      ...(ledger.separatedIds ?? NO_ACCOUNTS),
    ]),
    accounts: context.accounts,
    rates: context.rates,
    baseCurrency: context.baseCurrency,
    before,
    after,
    now: new Date().toISOString(),
  });
  if (effect === null) return null;
  const { delta } = effect.available;
  return {
    ...effect.available,
    tone: delta === 0 ? "neutral" : delta < 0 ? "over" : "ok",
    accounts: effect.accounts,
    onceChecked: effect.onceChecked,
  };
}

/**
 * What spreading a prévision does to its month: the server deletes it, its
 * movements stay without a prévision, and its first share is a new one. The
 * calculator keeps those movements inside the share, so once there are some its
 * account figures are wrong: none is announced.
 */
export function spreadEffect(
  ledger: MonthLedger,
  context: EffectContext,
  line: BudgetLine,
  share: number,
): MonthEffect | null {
  const source = lineItem(line);
  const effect = effectOf(ledger, context, source, {
    ...source,
    amount: share,
  });
  if (effect === null) return null;
  const freed = withoutLines(ledger, new Set([line.id]));
  const after = {
    ...freed,
    lines: [...freed.lines, { ...line, amount: share }],
  };
  const hasMovements = ledger.transactions.some(
    (transaction) => transaction.budgetLineId === line.id,
  );
  return {
    ...effect,
    ...impactBetween(ledger, after),
    accounts: hasMovements ? [] : effect.accounts,
  };
}

/** What a transfer announces: the accounts it moves, the disponible never. */
export function transferEffectOf(
  context: EffectContext,
  before: TransferItem | null,
  after: TransferItem | null,
): MonthEffect | null {
  const effect = transferEffect({
    accounts: context.accounts,
    rates: context.rates,
    baseCurrency: context.baseCurrency,
    before,
    after,
  });
  if (effect === null) return null;
  return {
    ...effect.available,
    tone: "neutral",
    accounts: effect.accounts,
    onceChecked: effect.onceChecked,
  };
}

/** A stored prévision as the calculator reads it. */
export function lineItem(line: BudgetLine): EffectItem {
  return {
    type: "budgetLine",
    id: line.id,
    kind: line.kind,
    amount: line.amount,
    accountId: line.accountId ?? null,
    assetId: line.assetId ?? null,
    checkedAt: line.checkedAt,
  };
}

/** A stored movement as the calculator reads it. */
export function transactionItem(transaction: Transaction): EffectItem {
  return {
    type: "transaction",
    id: transaction.id,
    kind: transaction.kind,
    amount: transaction.amount,
    accountId: transaction.accountId ?? null,
    assetId: transaction.assetId ?? null,
    budgetLineId: transaction.budgetLineId,
    checkedAt: transaction.checkedAt,
  };
}

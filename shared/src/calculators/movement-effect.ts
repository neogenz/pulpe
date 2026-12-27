/**
 * @fileoverview The effect of a movement before it is saved (PUL-389): on
 * « Disponible à dépenser », and on each account it moves when it touches a
 * separated account or carries an account « d'en face ». The disponible comes
 * from `BudgetFormulas` on the budget side of the month; an account's value
 * from the rules of `account-value.ts`.
 *
 * MIROIR SWIFT : `ios/Pulpe/Domain/Formulas/MovementEffect.swift`. Toute modif
 * ici se fait aussi là-bas, tests inclus, même commit (voir
 * `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import type {
  Asset,
  AssetDirection,
  BudgetLine,
  SupportedCurrency,
  TemplateLine,
  Transaction,
  TransactionKind,
} from '../../schemas.js';
import { moneyDifference, toCents, toUnits } from '../money.js';
import {
  movementSide,
  splitBySide,
  type SideAccount,
} from './account-sides.js';
import {
  countedCents,
  linkSign,
  transferCounts,
  transferredSince,
  type CheckedReal,
  type TransferMove,
} from './account-value.js';
import { BudgetFormulas } from './budget-formulas.js';

/** An account as `GET /v1/assets` sends it: an `Asset` fits. */
export type EffectAccount = SideAccount &
  Pick<Asset, 'name' | 'currency' | 'latestValue' | 'latestRecordedAt'>;

/** A movement as a form holds it, before or after the change. */
export interface EffectItem {
  type: 'budgetLine' | 'transaction';
  /** The stored row being edited or removed. */
  id?: string;
  kind: TransactionKind;
  /** Base currency. */
  amount: number;
  accountId: string | null;
  /** The account « d'en face » (« Versée sur », « Tiré de »). */
  assetId?: string | null;
  /** A transaction attached to a prévision. */
  budgetLineId?: string | null;
  checkedAt: string | null;
}

export interface AvailableEffect {
  before: number;
  after: number;
  delta: number;
}

/** One account that moves, in its own currency. */
export interface AccountEffect {
  accountId: string;
  name: string;
  direction: AssetDirection;
  currency: SupportedCurrency;
  before: number;
  after: number;
  /** The entry that already holds the transfer: the line reads « déjà compris dans ta saisie du … ». */
  includedIn?: string;
}

export interface MovementEffect {
  /** « Disponible à dépenser », budget side only. */
  available: AvailableEffect;
  accounts: AccountEffect[];
  /** The movement is not checked: its account lines read « Une fois pointée : ». */
  onceChecked: boolean;
}

export interface MovementEffectInput {
  /** The month as stored, both sides merged: a `BudgetLine` and a `Transaction` fit. */
  ledger: {
    budgetLines: readonly LedgerLine[];
    transactions: readonly LedgerTransaction[];
    rollover: number;
  };
  /**
   * The section accounts of the month joined with the separated accounts
   * loaded, so a separated movement never counts even with the flag off.
   */
  separatedIds: ReadonlySet<string>;
  /** Empty with the flag off: no account line then. */
  accounts: readonly EffectAccount[];
  rates: Partial<Record<SupportedCurrency, number>>;
  baseCurrency: SupportedCurrency;
  /** `null`: a creation. */
  before: EffectItem | null;
  /** `null`: a removal (delete, postpone). */
  after: EffectItem | null;
  /** The instant an unchecked movement is evaluated as checked. */
  now: string;
}

type LedgerLine = Pick<BudgetLine, 'id' | 'kind' | 'amount' | 'checkedAt'> & {
  accountId?: string | null;
  assetId?: string | null;
  isRollover?: boolean;
};
type LedgerTransaction = Pick<
  Transaction,
  'id' | 'kind' | 'amount' | 'checkedAt'
> & {
  accountId?: string | null;
  assetId?: string | null;
  budgetLineId?: string | null;
  sourceSavingsGoalId?: string | null;
};
interface LedgerState {
  budgetLines: LedgerLine[];
  transactions: LedgerTransaction[];
}

const NEW_ITEM_ID = 'movement-effect:new';

/**
 * `null` when there is nothing to announce: an amount of 0 or less, or an edit
 * that changes none of amount, kind, account, account « d'en face » or check.
 *
 * Account lines show only when the movement touches a separated account or
 * carries an account « d'en face », and only for the accounts that move. Each
 * starts from the account's value and adds what the change counts after its
 * last entry, an unchecked movement counted as checked at `now`. A debt never
 * goes below 0: a move the floor already absorbed is not recomputed, so
 * removing it overstates the announced value. An archived account or one
 * without a rate keeps its value and shows no line.
 */
export function movementEffect(
  input: MovementEffectInput,
): MovementEffect | null {
  const { ledger, separatedIds, before, after } = input;
  if (after === null ? before === null : after.amount <= 0) return null;
  if (before !== null && after !== null && !changes(before, after)) return null;

  // The disponible ignores checks, so the evaluated state serves both totals.
  const evaluated = after && {
    ...after,
    checkedAt: after.checkedAt ?? input.now,
  };
  const current: LedgerState = {
    budgetLines: [...ledger.budgetLines],
    transactions: [...ledger.transactions],
  };
  const next = applied(current, before, evaluated);
  const availableBefore = budgetRemaining(
    current,
    separatedIds,
    ledger.rollover,
  );
  const availableAfter = budgetRemaining(next, separatedIds, ledger.rollover);
  const showsAccounts =
    touches(before, current, separatedIds) ||
    touches(evaluated, next, separatedIds);

  return {
    available: {
      before: availableBefore,
      after: availableAfter,
      delta: moneyDifference(availableAfter, availableBefore),
    },
    accounts: showsAccounts
      ? accountEffects(input, current, next, evaluated ?? before)
      : [],
    onceChecked: after !== null && after.checkedAt === null,
  };
}

/** The template's starting disponible, budget lines only; `null` as above. */
export function templateLineEffect(input: {
  lines: readonly TemplateLine[];
  separatedIds: ReadonlySet<string>;
  before:
    | (Pick<TemplateLine, 'kind' | 'amount' | 'accountId'> & { id?: string })
    | null;
  after: Pick<TemplateLine, 'kind' | 'amount' | 'accountId'> | null;
}): AvailableEffect | null {
  const { lines, separatedIds, before, after } = input;
  if (after === null ? before === null : after.amount <= 0) return null;
  if (
    before !== null &&
    after !== null &&
    before.kind === after.kind &&
    before.amount === after.amount &&
    (before.accountId ?? null) === (after.accountId ?? null)
  ) {
    return null;
  }

  type Line = Pick<TemplateLine, 'id' | 'kind' | 'amount' | 'accountId'>;
  const startingAvailable = (state: readonly Line[]) =>
    BudgetFormulas.calculateTemplateTotals(
      splitBySide(state, [], separatedIds).budget.budgetLines,
    ).balance;
  const kept: Line[] = lines.filter((line) => line.id !== before?.id);
  const next = after
    ? [...kept, { ...after, id: before?.id ?? NEW_ITEM_ID }]
    : kept;
  const beforeValue = startingAvailable(lines);
  const afterValue = startingAvailable(next);
  return {
    before: beforeValue,
    after: afterValue,
    delta: moneyDifference(afterValue, beforeValue),
  };
}

export interface TransferItem extends TransferMove {
  /** The stored transfer being edited or removed. */
  id?: string;
}

/**
 * What noting, editing or deleting a transfer announces: no figure for the
 * disponible, and the accounts it moves, in their own currency with no
 * conversion and no floor. An account whose last entry already holds the
 * transfer shows `before === after` and `includedIn`. `null` as in
 * `movementEffect`, and when none of amount, accounts or instant changes.
 */
export function transferEffect(input: {
  accounts: readonly EffectAccount[];
  rates: Partial<Record<SupportedCurrency, number>>;
  baseCurrency: SupportedCurrency;
  before: TransferItem | null;
  after: TransferItem | null;
}): MovementEffect | null {
  const { before, after } = input;
  if (after === null ? before === null : after.amount <= 0) return null;
  if (
    before !== null &&
    after !== null &&
    before.amount === after.amount &&
    before.fromAssetId === after.fromAssetId &&
    before.toAssetId === after.toAssetId &&
    before.transferredAt === after.transferredAt
  ) {
    return null;
  }

  const item = after ?? before;
  const effects = input.accounts.flatMap((account): AccountEffect[] => {
    if (rateOf(account, input) === undefined) return [];

    const since = Date.parse(account.latestRecordedAt);
    const sinceFor = (move: TransferItem | null) =>
      move === null ? 0 : transferredSince(account.id, [move], since);
    const beforeCents = toCents(account.latestValue);
    const afterCents = beforeCents + sinceFor(after) - sinceFor(before);
    const isEnd =
      item !== null &&
      (item.fromAssetId === account.id || item.toAssetId === account.id);
    const included =
      afterCents === beforeCents &&
      isEnd &&
      !transferCounts(item, account.id, since);
    if (afterCents === beforeCents && !included) return [];
    return [
      {
        accountId: account.id,
        name: account.name,
        direction: account.direction,
        currency: account.currency,
        before: toUnits(beforeCents),
        after: toUnits(afterCents),
        ...(included ? { includedIn: account.latestRecordedAt } : {}),
      },
    ];
  });
  return {
    available: { before: 0, after: 0, delta: 0 },
    // « De » then « Vers ».
    accounts: inMoneyOrder(effects, [item?.fromAssetId, item?.toAssetId]),
    onceChecked: false,
  };
}

/** `undefined` for an account that shows no line: archived, or without a rate. */
function rateOf(
  account: EffectAccount,
  { rates, baseCurrency }: Pick<MovementEffectInput, 'rates' | 'baseCurrency'>,
): number | undefined {
  if (account.archivedAt !== null) return undefined;
  return account.currency === baseCurrency ? 1 : rates[account.currency];
}

/** The account the money leaves first, the one it reaches next, then the others. */
function inMoneyOrder(
  effects: AccountEffect[],
  ends: (string | null | undefined)[],
): AccountEffect[] {
  const rank = ({ accountId }: AccountEffect) => {
    const index = ends.indexOf(accountId);
    return index === -1 ? ends.length : index;
  };
  return effects.sort((a, b) => rank(a) - rank(b));
}

function changes(before: EffectItem, after: EffectItem): boolean {
  return (
    before.amount !== after.amount ||
    before.kind !== after.kind ||
    before.accountId !== after.accountId ||
    (before.assetId ?? null) !== (after.assetId ?? null) ||
    (before.checkedAt === null) !== (after.checkedAt === null)
  );
}

/**
 * The month once `before` is replaced by `after`. A removed prévision frees its
 * reals with its account and counterpart, like the trigger
 * `carry_account_to_freed_transactions`: a goal withdrawal never takes the
 * counterpart.
 */
function applied(
  state: LedgerState,
  before: EffectItem | null,
  after: EffectItem | null,
): LedgerState {
  let { budgetLines, transactions } = state;
  const storedId = before?.id;
  if (before !== null && storedId !== undefined) {
    if (before.type === 'budgetLine') {
      const stored = budgetLines.find((line) => line.id === storedId);
      budgetLines = budgetLines.filter((line) => line.id !== storedId);
      if (after?.type !== 'budgetLine') {
        transactions = transactions.map((transaction) =>
          transaction.budgetLineId === storedId
            ? {
                ...transaction,
                budgetLineId: null,
                accountId: stored?.accountId ?? null,
                assetId:
                  transaction.sourceSavingsGoalId == null
                    ? (stored?.assetId ?? null)
                    : (transaction.assetId ?? null),
              }
            : transaction,
        );
      }
    } else {
      transactions = transactions.filter(({ id }) => id !== storedId);
    }
  }
  if (after === null) return { budgetLines, transactions };

  const item = {
    id: after.id ?? storedId ?? NEW_ITEM_ID,
    kind: after.kind,
    amount: after.amount,
    checkedAt: after.checkedAt,
    accountId: after.accountId,
  };
  return after.type === 'budgetLine'
    ? {
        budgetLines: [...budgetLines, { ...item, assetId: after.assetId }],
        transactions,
      }
    : {
        budgetLines,
        transactions: [
          ...transactions,
          {
            ...item,
            assetId: after.assetId ?? null,
            budgetLineId: after.budgetLineId ?? null,
          },
        ],
      };
}

function budgetRemaining(
  state: LedgerState,
  separatedIds: ReadonlySet<string>,
  rollover: number,
): number {
  const { budget } = splitBySide(
    state.budgetLines,
    state.transactions,
    separatedIds,
  );
  return BudgetFormulas.calculateAllMetrics(
    budget.budgetLines,
    budget.transactions,
    rollover,
  ).remaining;
}

function touches(
  item: EffectItem | null,
  state: LedgerState,
  separatedIds: ReadonlySet<string>,
): boolean {
  if (item === null) return false;
  if (item.assetId != null) return true;
  const lineAccountIds = new Map(
    state.budgetLines.map((line) => [line.id, line.accountId ?? null]),
  );
  const budgetLineId = item.type === 'transaction' ? item.budgetLineId : null;
  return (
    movementSide(
      { accountId: item.accountId, budgetLineId },
      separatedIds,
      lineAccountIds,
    ) === 'separated'
  );
}

function accountEffects(
  input: MovementEffectInput,
  current: LedgerState,
  next: LedgerState,
  item: EffectItem | null,
): AccountEffect[] {
  const effects = input.accounts.flatMap((account) => {
    const rate = rateOf(account, input);
    if (rate === undefined) return [];

    const since = Date.parse(account.latestRecordedAt);
    const deltaCents =
      addedSince(account, next, since) - addedSince(account, current, since);
    const beforeCents = toCents(account.latestValue);
    const movedCents = beforeCents + Math.round(deltaCents / rate);
    const afterCents =
      account.direction === 'owe' ? Math.max(0, movedCents) : movedCents;
    if (afterCents === beforeCents) return [];
    return [
      {
        accountId: account.id,
        name: account.name,
        direction: account.direction,
        currency: account.currency,
        before: toUnits(beforeCents),
        after: toUnits(afterCents),
      },
    ];
  });
  // A Revenu leaves its origin for its « Compte », the rest the other way.
  const ends = [item?.accountId, item?.assetId];
  return inMoneyOrder(effects, item?.kind === 'income' ? ends.reverse() : ends);
}

/**
 * What the month's movements add to `account` after its last entry, signed,
 * in base-currency cents: what each prévision counts now minus what it counted
 * then, and each free movement checked after it.
 */
function addedSince(
  account: EffectAccount,
  state: LedgerState,
  since: number,
): number {
  const realsByLine = new Map<string, CheckedReal[]>();
  for (const { budgetLineId, amount, checkedAt } of state.transactions) {
    if (budgetLineId == null || checkedAt === null) continue;
    realsByLine.set(budgetLineId, [
      ...(realsByLine.get(budgetLineId) ?? []),
      { amount, checkedAt },
    ]);
  }

  const linesCents = state.budgetLines.reduce((sum, line) => {
    const sign = linkSign(account, line);
    if (sign === 0) return sum;
    const counted = { ...line, checkedReals: realsByLine.get(line.id) ?? [] };
    return (
      sum +
      sign * (countedCents(counted, Infinity) - countedCents(counted, since))
    );
  }, 0);
  const freeCents = state.transactions.reduce((sum, transaction) => {
    const { budgetLineId, checkedAt } = transaction;
    if (budgetLineId != null || checkedAt === null) return sum;
    if (Date.parse(checkedAt) <= since) return sum;
    return sum + linkSign(account, transaction) * toCents(transaction.amount);
  }, 0);
  return linesCents + freeCents;
}

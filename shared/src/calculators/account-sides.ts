/**
 * @fileoverview Which side of the month a movement is on, and which accounts
 * a list offers (PUL-388). One rule decides the side: the movement's
 * « Compte ». A separated account puts it outside every budget total; a real
 * attached to a prévision follows its prévision's account; no account keeps it
 * in the budget.
 *
 * MIROIR SWIFT : `ios/Pulpe/Domain/Formulas/AccountSides.swift`. Toute modif
 * ici se fait aussi là-bas, tests inclus, même commit (voir
 * `.claude/rules/00-architecture/formula-mirrors-ts-swift.md`).
 */

import type { Asset, SupportedCurrency } from '../../schemas.js';

export type AccountSide = 'budget' | 'separated';

/** The part of an account the side rules read. */
export type SideAccount = Pick<
  Asset,
  'id' | 'direction' | 'archivedAt' | 'separatedFromBudget'
>;

/** A side's movements, in their input order. */
export interface SideMovements<L, T> {
  budgetLines: L[];
  transactions: T[];
}

/**
 * The lists a form asks for. Each later story adds its own list without
 * changing the others.
 */
export type AccountListRequest =
  | { list: 'account'; selectedId?: string | null }
  | { list: 'defaultAccount' };

/** « Comparer avec mes comptes » (PUL-391): its balance lines and « Choisir ». */
export interface ReconcileListRequest {
  list: 'reconcile';
  /** The budget currency. */
  currency: SupportedCurrency;
}

/** `own` and `owe` are the budget side; each group keeps the input order. */
export interface AccountChoices<A> {
  own: A[];
  owe: A[];
  separated: A[];
}

/** Every separated account, archived ones included: their movements stay apart. */
export function separatedAccountIds(
  accounts: readonly SideAccount[],
): Set<string> {
  return new Set(
    accounts
      .filter((account) => account.separatedFromBudget)
      .map((account) => account.id),
  );
}

/**
 * The account that decides the side: the prévision's for a real attached to a
 * known prévision; its own once the prévision is gone.
 */
function sideAccountId(
  movement: { accountId?: string | null; budgetLineId?: string | null },
  lineAccountIds: ReadonlyMap<string, string | null>,
): string | null {
  if (
    movement.budgetLineId != null &&
    lineAccountIds.has(movement.budgetLineId)
  ) {
    return lineAccountIds.get(movement.budgetLineId) ?? null;
  }
  return movement.accountId ?? null;
}

export function movementSide(
  movement: { accountId?: string | null; budgetLineId?: string | null },
  separatedIds: ReadonlySet<string>,
  lineAccountIds: ReadonlyMap<string, string | null>,
): AccountSide {
  const accountId = sideAccountId(movement, lineAccountIds);
  return accountId !== null && separatedIds.has(accountId)
    ? 'separated'
    : 'budget';
}

/**
 * The month split by side: the budget's movements, and one entry per
 * separated account that has some, keyed by account id. Template lines split
 * the same way, with no transactions. Without a separated account, the budget
 * side is the input, in the same order.
 */
export function splitBySide<
  L extends { id: string; accountId?: string | null },
  T extends { accountId?: string | null; budgetLineId?: string | null },
>(
  budgetLines: readonly L[],
  transactions: readonly T[],
  separatedIds: ReadonlySet<string>,
): {
  budget: SideMovements<L, T>;
  separated: Map<string, SideMovements<L, T>>;
} {
  const lineAccountIds = new Map(
    budgetLines.map((line) => [line.id, line.accountId ?? null]),
  );
  const budget: SideMovements<L, T> = { budgetLines: [], transactions: [] };
  const separated = new Map<string, SideMovements<L, T>>();
  const sideOf = (movement: {
    accountId?: string | null;
    budgetLineId?: string | null;
  }) => {
    const accountId = sideAccountId(movement, lineAccountIds);
    if (accountId === null || !separatedIds.has(accountId)) return budget;
    const section = separated.get(accountId) ?? {
      budgetLines: [],
      transactions: [],
    };
    separated.set(accountId, section);
    return section;
  };

  for (const line of budgetLines) sideOf(line).budgetLines.push(line);
  for (const transaction of transactions) {
    sideOf(transaction).transactions.push(transaction);
  }
  return { budget, separated };
}

/**
 * What a list offers. « Compte »: the budget's own and owe accounts, then the
 * separated ones; an archived account only when it is the stored choice, in
 * its own group (CA18). « Compte par défaut »: the budget's accounts only,
 * never a separated one (CA5). The comparison: its balance lines are the
 * budget's active accounts in the budget currency, and « Choisir » the
 * separated own ones, active, in that currency (PUL-391 CA1, CA7).
 */
export function accountChoices<A extends SideAccount & Pick<Asset, 'currency'>>(
  accounts: readonly A[],
  request: ReconcileListRequest,
): AccountChoices<A>;
export function accountChoices<A extends SideAccount>(
  accounts: readonly A[],
  request: AccountListRequest,
): AccountChoices<A>;
export function accountChoices<
  A extends SideAccount & Partial<Pick<Asset, 'currency'>>,
>(
  accounts: readonly A[],
  request: AccountListRequest | ReconcileListRequest,
): AccountChoices<A> {
  const selectedId = request.list === 'account' ? request.selectedId : null;
  const currency = request.list === 'reconcile' ? request.currency : null;
  const offered = accounts.filter(
    (account) =>
      (account.archivedAt === null || account.id === selectedId) &&
      (currency === null || account.currency === currency),
  );
  const budgetSide = offered.filter((account) => !account.separatedFromBudget);
  const separated = offered.filter(
    (account) =>
      account.separatedFromBudget &&
      (request.list !== 'reconcile' || account.direction === 'own'),
  );
  return {
    own: budgetSide.filter((account) => account.direction === 'own'),
    owe: budgetSide.filter((account) => account.direction === 'owe'),
    separated: request.list === 'defaultAccount' ? [] : separated,
  };
}

export function isAccountOffered(
  accounts: readonly SideAccount[],
  request: AccountListRequest,
  accountId: string,
): boolean {
  const { own, owe, separated } = accountChoices(accounts, request);
  return [...own, ...owe, ...separated].some(
    (account) => account.id === accountId,
  );
}

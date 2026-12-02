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

import type {
  Asset,
  SupportedCurrency,
  TransactionKind,
} from '../../schemas.js';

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
  | {
      list: 'account';
      selectedId?: string | null;
      /** A Revenu's frozen origin: when it is an `own`, no separated « Compte » is offered. */
      counterpartId?: string | null;
    }
  | { list: 'defaultAccount' }
  | {
      list: 'counterpart';
      kind: TransactionKind;
      /** The movement's « Compte »: `null` is « Aucun », on the budget side. */
      accountId: string | null;
      selectedId?: string | null;
    };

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
  const selectedId =
    request.list === 'account' || request.list === 'counterpart'
      ? request.selectedId
      : null;
  const currency = request.list === 'reconcile' ? request.currency : null;
  const offered = accounts.filter(
    (account) =>
      (account.archivedAt === null || account.id === selectedId) &&
      (currency === null || account.currency === currency),
  );
  if (request.list === 'counterpart') {
    return counterpartChoices(accounts, offered, request);
  }
  const budgetSide = offered.filter((account) => !account.separatedFromBudget);
  const separated = offered.filter(
    (account) =>
      account.separatedFromBudget &&
      (request.list !== 'reconcile' || account.direction === 'own'),
  );
  const originIsOwn =
    request.list === 'account' &&
    accounts.some(
      (account) =>
        account.id === request.counterpartId && account.direction === 'own',
    );
  return {
    own: budgetSide.filter((account) => account.direction === 'own'),
    owe: budgetSide.filter((account) => account.direction === 'owe'),
    separated:
      request.list === 'defaultAccount'
        ? []
        : originIsOwn
          ? separated.filter((account) => account.id === selectedId)
          : separated,
  };
}

/**
 * The accounts « d'en face » of a movement. Épargne and Revenu: my own accounts,
 * budget or separated, when the « Compte » is on the budget side. Dépense: my
 * debts, and my separated own accounts when the « Compte » is on the budget
 * side, never a budget own (that is a transfer). The chosen one always stays.
 */
function counterpartChoices<A extends SideAccount>(
  accounts: readonly A[],
  offered: readonly A[],
  request: Extract<AccountListRequest, { list: 'counterpart' }>,
): AccountChoices<A> {
  const { kind, accountId, selectedId } = request;
  const accountOnBudgetSide = !accounts.some(
    (account) => account.id === accountId && account.separatedFromBudget,
  );
  const proposes = (account: A) =>
    account.direction === 'owe'
      ? kind === 'expense'
      : accountOnBudgetSide &&
        (kind !== 'expense' || account.separatedFromBudget);
  const kept = offered.filter(
    (account) => account.id === selectedId || proposes(account),
  );
  return {
    own: kept.filter(
      (account) => !account.separatedFromBudget && account.direction === 'own',
    ),
    owe: kept.filter(
      (account) => !account.separatedFromBudget && account.direction === 'owe',
    ),
    separated: kept.filter((account) => account.separatedFromBudget),
  };
}

export type CounterpartLabel = 'paidInto' | 'repaid' | 'drawnFrom';

/** The field's name follows its list: a Dépense with no account to pay into repays a debt. */
export function counterpartLabel(
  kind: TransactionKind,
  choices: AccountChoices<Pick<Asset, 'direction'>>,
): CounterpartLabel {
  if (kind === 'income') return 'drawnFrom';
  if (kind === 'saving') return 'paidInto';
  return [...choices.own, ...choices.owe, ...choices.separated].some(
    (account) => account.direction === 'own',
  )
    ? 'paidInto'
    : 'repaid';
}

/** The counterpart stored with the movement being edited. */
export interface StoredCounterpart {
  kind: TransactionKind;
  accountId: string | null;
  counterpartId: string | null;
}

/**
 * The counterpart to keep after the nature or the « Compte » changed: the
 * current one when the new list still offers it (never across a Revenu, whose
 * origin is another thing), else the stored one when the form is back on its
 * stored nature and « Compte », else none. A saved Revenu's origin is frozen:
 * it survives being archived, but still follows the lists' rules.
 */
export function keptCounterpart(
  accounts: readonly SideAccount[],
  change: {
    from: { kind: TransactionKind; counterpartId: string | null };
    to: { kind: TransactionKind; accountId: string | null };
    stored: StoredCounterpart | null;
  },
): string | null {
  const { from, to, stored } = change;
  if (
    from.kind === 'income' &&
    to.kind === 'income' &&
    stored?.kind === 'income' &&
    from.counterpartId !== null &&
    from.counterpartId === stored.counterpartId &&
    isAccountOffered(
      accounts.map((account) =>
        account.id === from.counterpartId
          ? { ...account, archivedAt: null }
          : account,
      ),
      { list: 'counterpart', kind: 'income', accountId: to.accountId },
      from.counterpartId,
    )
  ) {
    return from.counterpartId;
  }
  const sameFamily =
    from.kind === to.kind || (from.kind !== 'income' && to.kind !== 'income');
  if (
    from.counterpartId !== null &&
    sameFamily &&
    isAccountOffered(
      accounts,
      { list: 'counterpart', kind: to.kind, accountId: to.accountId },
      from.counterpartId,
    )
  ) {
    return from.counterpartId;
  }
  return stored?.kind === to.kind && stored.accountId === to.accountId
    ? stored.counterpartId
    : null;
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

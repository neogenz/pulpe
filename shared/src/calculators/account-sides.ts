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
  AssetDirection,
  SupportedCurrency,
  TransactionKind,
} from '../../schemas.js';

export type AccountSide = 'budget' | 'separated';

/** The part of an account the side rules read. */
export type SideAccount = Pick<
  Asset,
  'id' | 'direction' | 'archivedAt' | 'separatedFromBudget' | 'currency'
>;

/** A side's movements, in their input order. */
export interface SideMovements<L, T> {
  budgetLines: L[];
  transactions: T[];
}

/** The lists a form asks for. */
export type AccountListRequest =
  | {
      list: 'account';
      selectedId?: string | null;
      /** A Revenu's frozen origin: when it is an `own`, no separated « Compte » is offered. */
      counterpartId?: string | null;
      /** The « Versée sur » / « Tiré de » account of the form: never offered as « Compte ». */
      linkedId?: string | null;
    }
  | { list: 'defaultAccount' }
  | {
      list: 'counterpart';
      kind: TransactionKind;
      /** The movement's « Compte »: `null` is « Aucun », on the budget side. */
      accountId: string | null;
      selectedId?: string | null;
    }
  /** « De » of a transfer: my own accounts, both sides. */
  | { list: 'transferFrom'; selectedId?: string | null }
  /**
   * « Vers »: my own accounts of the same currency as « De »; both sides when
   * `allowCrossSide` is true (creation, PUL-396), same side otherwise (editing
   * an existing `asset_transfer`).
   */
  | {
      list: 'transferTo';
      fromId: string | null;
      selectedId?: string | null;
      allowCrossSide?: boolean;
    }
  /** « Cet argent est sur un de tes comptes ? » (CA13), on a new account. */
  | {
      list: 'creationSource';
      currency: SupportedCurrency;
      direction: AssetDirection;
      separatedFromBudget: boolean;
      value: number;
    }
  /**
   * « Son argent est sur » (PUL-388): the budget's own accounts a separated
   * account's money can be on. `accountId` is absent on a creation.
   */
  | {
      list: 'holdingAccount';
      accountId?: string;
      currency: SupportedCurrency;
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
export function accountChoices<A extends SideAccount>(
  accounts: readonly A[],
  request: AccountListRequest | ReconcileListRequest,
): AccountChoices<A> {
  if (request.list === 'creationSource') {
    return creationSourceChoices(accounts, request);
  }
  if (request.list === 'holdingAccount') {
    return holdingAccountChoices(accounts, request);
  }
  const selectedId =
    request.list === 'account' ||
    request.list === 'counterpart' ||
    request.list === 'transferFrom' ||
    request.list === 'transferTo'
      ? request.selectedId
      : null;
  const currency = request.list === 'reconcile' ? request.currency : null;
  const offered = accounts.filter(
    (account) =>
      (account.archivedAt === null || account.id === selectedId) &&
      (currency === null || account.currency === currency) &&
      !(request.list === 'account' && account.id === request.linkedId),
  );
  if (request.list === 'counterpart') {
    return counterpartChoices(accounts, offered, request);
  }
  if (request.list === 'transferFrom') return ownChoices(offered);
  if (request.list === 'transferTo') {
    return transferToChoices(
      accounts,
      offered,
      request.fromId,
      selectedId,
      request.allowCrossSide ?? false,
    );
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
 * side, never a budget own (that is a transfer). The chosen one stays, but
 * never the movement's own « Compte »: both fields cannot name one account.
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
    (account) =>
      account.id !== accountId &&
      (account.id === selectedId || proposes(account)),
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

function ownChoices<A extends SideAccount>(
  accounts: readonly A[],
): AccountChoices<A> {
  const own = accounts.filter((account) => account.direction === 'own');
  return {
    own: own.filter((account) => !account.separatedFromBudget),
    owe: [],
    separated: own.filter((account) => account.separatedFromBudget),
  };
}

/** The chosen one stays unless it crosses the currency or is « De » itself. */
function transferToChoices<A extends SideAccount>(
  accounts: readonly A[],
  offered: readonly A[],
  fromId: string | null,
  selectedId: string | null | undefined,
  allowCrossSide = false,
): AccountChoices<A> {
  const from = accounts.find((account) => account.id === fromId);
  if (from === undefined) return { own: [], owe: [], separated: [] };
  return ownChoices(
    offered.filter(
      (account) =>
        account.id !== from.id &&
        account.currency === from.currency &&
        (allowCrossSide ||
          account.id === selectedId ||
          account.separatedFromBudget === from.separatedFromBudget),
    ),
  );
}

function creationSourceChoices<A extends SideAccount>(
  accounts: readonly A[],
  request: Extract<AccountListRequest, { list: 'creationSource' }>,
): AccountChoices<A> {
  const funded =
    request.direction === 'own' &&
    request.separatedFromBudget &&
    request.value > 0;
  return {
    own: funded
      ? accounts.filter(
          (account) =>
            account.archivedAt === null &&
            account.direction === 'own' &&
            !account.separatedFromBudget &&
            account.currency === request.currency,
        )
      : [],
    owe: [],
    separated: [],
  };
}

function holdingAccountChoices<A extends SideAccount>(
  accounts: readonly A[],
  request: Extract<AccountListRequest, { list: 'holdingAccount' }>,
): AccountChoices<A> {
  return {
    own: accounts.filter(
      (account) =>
        account.direction === 'own' &&
        !account.separatedFromBudget &&
        account.currency === request.currency &&
        account.id !== request.accountId &&
        (account.archivedAt === null || account.id === request.selectedId),
    ),
    owe: [],
    separated: [],
  };
}

/** The active separated own accounts whose money is on one of `holdingIds`, input order kept. */
export function accountsHeldOn<
  T extends Pick<
    Asset,
    | 'id'
    | 'direction'
    | 'archivedAt'
    | 'separatedFromBudget'
    | 'holdingAccountId'
  >,
>(accounts: readonly T[], holdingIds: readonly string[]): T[] {
  return accounts.filter(
    (account) =>
      account.direction === 'own' &&
      account.separatedFromBudget &&
      account.archivedAt === null &&
      account.holdingAccountId != null &&
      holdingIds.includes(account.holdingAccountId),
  );
}

/**
 * « Cet argent compte-t-il déjà dans ton budget ? » shows only for a funded
 * account in the budget's currency: a Dépense of the budget has no rate.
 */
export function offersBudgetFunding(input: {
  fundedFromAssetId: string | null | undefined;
  currency: SupportedCurrency;
  baseCurrency: SupportedCurrency;
}): boolean {
  return (
    input.fundedFromAssetId != null && input.currency === input.baseCurrency
  );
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

/** « Noter un virement » on this account (CA1, CA5, CA7). */
export function offersTransfer(
  accounts: readonly SideAccount[],
  accountId: string,
): boolean {
  const active = accounts.filter(
    (account) => account.archivedAt === null && account.direction === 'own',
  );
  const account = active.find(({ id }) => id === accountId);
  return (
    account !== undefined &&
    active.some(
      ({ id, currency }) => id !== accountId && currency === account.currency,
    )
  );
}

export type TransferToHint =
  | { kind: 'noOtherInCurrency'; currency: SupportedCurrency }
  | { kind: 'separatedNotOffered' }
  | { kind: 'budgetNotOffered' };

/** True when « De » and « Vers » sit on opposite sides (budget ↔ separated, PUL-396). */
export function isCrossSideTransfer(
  accounts: readonly SideAccount[],
  fromId: string | null | undefined,
  toId: string | null | undefined,
): boolean {
  if (!fromId || !toId || fromId === toId) return false;
  const from = accounts.find((account) => account.id === fromId);
  const to = accounts.find((account) => account.id === toId);
  return (
    from !== undefined &&
    to !== undefined &&
    from.separatedFromBudget !== to.separatedFromBudget
  );
}

/** The sentence under « Vers » (CA4 to CA7), `null` without one. */
export function transferToHint(
  accounts: readonly SideAccount[],
  fromId: string | null,
  allowCrossSide = false,
): TransferToHint | null {
  const from = accounts.find((account) => account.id === fromId);
  if (from === undefined) return null;
  const others = accounts.filter(
    (account) =>
      account.id !== from.id &&
      account.archivedAt === null &&
      account.direction === 'own' &&
      account.currency === from.currency,
  );
  if (others.length === 0) {
    return { kind: 'noOtherInCurrency', currency: from.currency };
  }
  if (allowCrossSide) return null;
  const otherSide = others.some(
    (account) => account.separatedFromBudget !== from.separatedFromBudget,
  );
  if (!otherSide) return null;
  return {
    kind: from.separatedFromBudget ? 'budgetNotOffered' : 'separatedNotOffered',
  };
}

/**
 * « Vers » after « De » changed: « De » picked as « Vers » swaps them (CA4),
 * else the current « Vers » while the new list offers it (the stored one only
 * while « De » is the stored « De »), else the only account offered (CA2).
 */
export function keptTransferTo(
  accounts: readonly SideAccount[],
  change: {
    fromId: string | null;
    toId: string | null;
    previousFromId: string | null;
    stored?: { fromId: string | null; toId: string | null };
    allowCrossSide?: boolean;
  },
): string | null {
  const {
    fromId,
    toId,
    previousFromId,
    stored,
    allowCrossSide = false,
  } = change;
  const request: AccountListRequest = {
    list: 'transferTo',
    fromId,
    selectedId: fromId === stored?.fromId ? stored?.toId : undefined,
    allowCrossSide,
  };
  if (fromId !== null && fromId === toId) {
    return previousFromId !== null &&
      isAccountOffered(accounts, request, previousFromId)
      ? previousFromId
      : null;
  }
  if (toId !== null && isAccountOffered(accounts, request, toId)) return toId;
  const { own, owe, separated } = accountChoices(accounts, request);
  const only = [...own, ...owe, ...separated];
  return only.length === 1 ? only[0].id : null;
}

/**
 * French writes « d' » rather than « de » before this name, accented or not:
 * « Virement d'Épargne », but « Virement de Yuh ».
 */
export function nameStartsWithVowel(name: string): boolean {
  return /^[aeiouœæ]/i.test(name.normalize('NFD'));
}

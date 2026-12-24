import type {
  Asset,
  Transaction,
  BudgetLine,
  TransactionKind,
} from 'pulpe-shared';
import { calculateAllConsumptions } from '@core/budget/budget-line-consumption';
import {
  isDataRow,
  type BudgetLineTableItem,
  type GroupHeaderTableItem,
  type LinkedCounterpart,
  type TableRowItem,
  type TransactionTableItem,
} from './table-items.view-model';
import { normalizeText } from '@core/normalize-text';
import {
  KIND_ICONS,
  GROUP_LABELS,
  RECURRENCE_ORDER,
  KIND_ORDER,
  getKindIcon,
  getAllocationLabel,
  getTransactionCountLabel,
  getSignedAmount,
  calculatePercentage,
  consumptionProgressMessage,
  safeParseDate,
  getBudgetConsumptionState,
} from './budget-item-constants';

type BudgetItemWithBalance =
  | { item: BudgetLine; cumulativeBalance: number; itemType: 'budget_line' }
  | { item: Transaction; cumulativeBalance: number; itemType: 'transaction' };

/**
 * Cross-budget context for the "report to next month" action (PUL-22).
 * Carried into each item's metadata so the dumb menu components can read
 * disable state + target label without injecting the store.
 */
interface PostponeContext {
  hasNextMonthBudget: boolean;
  nextMonthLabel: string;
}

const NO_POSTPONE_CONTEXT: PostponeContext = {
  hasNextMonthBudget: false,
  nextMonthLabel: '',
};

function compareBudgetLines(a: BudgetLine, b: BudgetLine): number {
  const recurrenceDiff =
    (RECURRENCE_ORDER[a.recurrence] ?? Number.MAX_SAFE_INTEGER) -
    (RECURRENCE_ORDER[b.recurrence] ?? Number.MAX_SAFE_INTEGER);
  if (recurrenceDiff !== 0) return recurrenceDiff;

  const aTimestamp = safeParseDate(a.createdAt ?? null);
  const bTimestamp = safeParseDate(b.createdAt ?? null);
  const dateDiff = aTimestamp - bTimestamp;
  if (dateDiff !== 0) return dateDiff;

  const aKindOrder = KIND_ORDER[a.kind] ?? Number.MAX_SAFE_INTEGER;
  const bKindOrder = KIND_ORDER[b.kind] ?? Number.MAX_SAFE_INTEGER;
  const kindDiff = aKindOrder - bKindOrder;
  if (kindDiff !== 0) return kindDiff;

  return a.name.localeCompare(b.name);
}

function compareTransactions(a: Transaction, b: Transaction): number {
  const aTimestamp = safeParseDate(a.transactionDate ?? a.createdAt ?? null);
  const bTimestamp = safeParseDate(b.transactionDate ?? b.createdAt ?? null);
  const dateDiff = aTimestamp - bTimestamp;
  if (dateDiff !== 0) return dateDiff;

  const aKindOrder = KIND_ORDER[a.kind] ?? Number.MAX_SAFE_INTEGER;
  const bKindOrder = KIND_ORDER[b.kind] ?? Number.MAX_SAFE_INTEGER;
  const kindDiff = aKindOrder - bKindOrder;
  if (kindDiff !== 0) return kindDiff;

  return a.name.localeCompare(b.name);
}

function compareItems(
  a: BudgetItemWithBalance,
  b: BudgetItemWithBalance,
): number {
  if (a.itemType !== b.itemType) {
    return a.itemType === 'budget_line' ? -1 : 1;
  }

  if (a.itemType === 'budget_line' && b.itemType === 'budget_line') {
    return compareBudgetLines(a.item, b.item);
  }

  if (a.itemType === 'transaction' && b.itemType === 'transaction') {
    return compareTransactions(a.item, b.item);
  }

  return 0;
}

function createDisplayItems(
  budgetLines: BudgetLine[],
  transactions: Transaction[],
): BudgetItemWithBalance[] {
  const items: BudgetItemWithBalance[] = [];

  budgetLines.forEach((line) => {
    items.push({
      item: line,
      cumulativeBalance: 0,
      itemType: 'budget_line',
    });
  });

  const freeTransactions = transactions.filter((tx) => !tx.budgetLineId);
  freeTransactions.forEach((transaction) => {
    items.push({
      item: transaction,
      cumulativeBalance: 0,
      itemType: 'transaction',
    });
  });

  return items;
}

function calculateBalancesInDisplayOrder(
  items: TableRowItem[],
  consumptionMap: Map<string, { consumed: number }>,
  openingBalance = 0,
): void {
  let runningBalance = openingBalance;

  items.forEach((item) => {
    if (!isDataRow(item)) return;

    const kind = item.data.kind;
    let effectiveAmount = item.data.amount;

    if (item.metadata.itemType === 'budget_line') {
      const consumption = consumptionMap.get(item.data.id);
      if (consumption) {
        effectiveAmount = Math.max(item.data.amount, consumption.consumed);
      }
    }

    const isAllocatedTransaction =
      item.metadata.itemType === 'transaction' &&
      'budgetLineId' in item.data &&
      !!item.data.budgetLineId;

    if (!isAllocatedTransaction) {
      const signedAmount = getSignedAmount(kind, effectiveAmount);
      runningBalance += signedAmount;
    }

    item.metadata.cumulativeBalance = runningBalance;
  });
}

function insertGroupHeaders(
  items: (BudgetLineTableItem | TransactionTableItem)[],
): TableRowItem[] {
  if (items.length === 0) return [];

  const grouped = new Map<
    TransactionKind,
    (BudgetLineTableItem | TransactionTableItem)[]
  >();

  items.forEach((item) => {
    const kind = item.data.kind;
    if (!grouped.has(kind)) grouped.set(kind, []);
    grouped.get(kind)!.push(item);
  });

  const result: TableRowItem[] = [];
  const kindOrder: TransactionKind[] = ['income', 'saving', 'expense'];

  kindOrder.forEach((kind) => {
    const kindItems = grouped.get(kind);
    if (!kindItems?.length) return;

    const header: GroupHeaderTableItem = {
      metadata: {
        itemType: 'group_header' as const,
        groupKind: kind,
        groupLabel: GROUP_LABELS[kind],
        groupIcon: KIND_ICONS[kind],
        itemCount: kindItems.length,
      },
    };
    result.push(header);

    result.push(...kindItems);
  });

  return result;
}

/**
 * Transloco key explaining why "Reporter au mois suivant" is disabled, or `null`
 * when it's enabled. Only computed for postpone-relevant items (`isRelevant`):
 * irrelevant ones are hidden, not greyed (PUL-22 — mirrors how spread hides
 * income/already-spread rather than disabling them). Precedence: already pointed
 * wins over the missing next-month budget — un-pointing a line that still has no
 * target month would leave it blocked, so the pointed reason is the honest one.
 */
function getPostponeDisabledReason(
  isRelevant: boolean,
  checkedAt: string | null,
  hasNextMonthBudget: boolean,
): string | null {
  if (!isRelevant) return null;
  if (checkedAt !== null) return 'budget.postponeUnavailableChecked';
  if (!hasNextMonthBudget) return 'budget.postponeDisabledTooltip';
  return null;
}

export type LinkedAssets = ReadonlyMap<
  string,
  Pick<Asset, 'name' | 'direction'>
>;

const NO_LINKED_ASSETS: LinkedAssets = new Map();

// « Versée sur Pilier 3a »: the account of Mon patrimoine a line moves money to or from.
function linkedCounterpart(
  budgetLine: BudgetLine,
  linkedAssets: LinkedAssets,
): LinkedCounterpart | null {
  const asset = budgetLine.assetId
    ? linkedAssets.get(budgetLine.assetId)
    : undefined;
  if (!asset) return null;
  if (budgetLine.kind === 'income') {
    return { labelKey: 'netWorth.link.drawnFrom', name: asset.name };
  }
  return {
    labelKey:
      asset.direction === 'owe'
        ? 'netWorth.link.oweLabel'
        : 'netWorth.link.ownLabel',
    name: asset.name,
  };
}

function createBudgetLineViewModel(
  budgetLine: BudgetLine,
  consumptionMap: Map<string, { consumed: number; transactionCount: number }>,
  postpone: PostponeContext,
  savingsWithdrawalOriginLabel: string,
  linkedAssets: LinkedAssets,
): BudgetLineTableItem {
  const isPropagationLocked =
    !!budgetLine.templateLineId && !!budgetLine.isManuallyAdjusted;
  const consumption = consumptionMap.get(budgetLine.id);
  const consumed = consumption?.consumed ?? 0;
  const transactionCount = consumption?.transactionCount ?? 0;
  const percentage = calculatePercentage(budgetLine.amount, consumed);
  const progressMessage = consumptionProgressMessage(
    budgetLine.amount,
    consumed,
    percentage,
  );
  const hasTransactions = transactionCount > 0;
  // A one-off forecast with no allocated transactions can be reported; a
  // recurring line, a consumed envelope, or a spread occurrence cannot (those
  // stay hidden). Moving a single spread occurrence would break its group's
  // cross-month distribution (PUL-17 × PUL-22). A savings-withdrawal half is
  // excluded too — reporting one side would orphan its M/M+1 sibling (PUL-292).
  const isPostponeRelevant =
    budgetLine.recurrence === 'one_off' &&
    transactionCount === 0 &&
    !budgetLine.spreadGroupId &&
    !budgetLine.savingsWithdrawalGroupId;
  const postponeDisabledReason = getPostponeDisabledReason(
    isPostponeRelevant,
    budgetLine.checkedAt,
    postpone.hasNextMonthBudget,
  );

  return {
    data: budgetLine,
    metadata: {
      itemType: 'budget_line',
      cumulativeBalance: 0,
      isTemplateLinked: !!budgetLine.templateLineId,
      isPropagationLocked,
      canResetFromTemplate: isPropagationLocked,
      showPostpone: isPostponeRelevant,
      isPostponeDisabled: postponeDisabledReason !== null,
      postponeDisabledReason,
      postponeTargetLabel: postpone.nextMonthLabel,
      kindIcon: getKindIcon(budgetLine.kind),
      allocationLabel: getAllocationLabel(budgetLine.kind),
      displayName: budgetLine.name,
      isSpread: !!budgetLine.spreadGroupId,
      spreadGroupId: budgetLine.spreadGroupId ?? null,
      canSpread:
        budgetLine.recurrence === 'one_off' &&
        budgetLine.kind !== 'income' &&
        !budgetLine.spreadGroupId &&
        !budgetLine.savingsWithdrawalGroupId &&
        budgetLine.amount > 0,
      isRecurringOutflow:
        budgetLine.recurrence === 'fixed' && budgetLine.kind !== 'income',
      // PUL-292 — the two halves of a pioche both carry the group id; kind splits
      // them: income → the badged Revenu, saving → the M+1 « Remettre sur ton
      // épargne » repayment (its origin month is the viewed budget's month − 1).
      isSavingsWithdrawalIncome:
        budgetLine.kind === 'income' && !!budgetLine.savingsWithdrawalGroupId,
      savingsWithdrawalOriginLabel:
        budgetLine.kind === 'saving' && budgetLine.savingsWithdrawalGroupId
          ? savingsWithdrawalOriginLabel
          : null,
      counterpart: linkedCounterpart(budgetLine, linkedAssets),
      // Un retrait annoncé se pointe comme les autres prévisions, mais son état
      // vient de sa réalisation (le revenu réel couvre le montant), jamais de
      // `checkedAt` que le serveur refuse sur une source vivante. Une source
      // orpheline (objectif supprimé) redevient une prévision ordinaire.
      isPointed: budgetLine.sourceSavingsGoalId
        ? budgetLine.amount - consumed <= 0
        : !!budgetLine.checkedAt,
    },
    consumption: {
      consumed,
      transactionCount,
      percentage,
      transactionCountLabel: getTransactionCountLabel(
        budgetLine.kind,
        transactionCount,
      ),
      hasTransactions,
      consumptionState: getBudgetConsumptionState(
        percentage,
        hasTransactions,
        budgetLine.kind,
        progressMessage.key === 'budgetLine.exceededBy',
      ),
    },
  };
}

/** Rebuilds one budget-line item with the same metadata rules as the list view. */
export function createBudgetLineTableItem(params: {
  budgetLine: BudgetLine;
  transactions: Transaction[];
  postpone?: PostponeContext;
  savingsWithdrawalOriginLabel?: string;
  linkedAssets?: LinkedAssets;
}): BudgetLineTableItem {
  const {
    budgetLine,
    transactions,
    postpone = NO_POSTPONE_CONTEXT,
    savingsWithdrawalOriginLabel = '',
    linkedAssets = NO_LINKED_ASSETS,
  } = params;
  return createBudgetLineViewModel(
    budgetLine,
    calculateAllConsumptions([budgetLine], transactions),
    postpone,
    savingsWithdrawalOriginLabel,
    linkedAssets,
  );
}

function createTransactionViewModel(
  transaction: Transaction,
  postpone: PostponeContext,
): TransactionTableItem {
  // Only free transactions reach this builder (allocated ones are filtered out);
  // always offer postpone — a pointed one is shown greyed with a reason, not hidden.
  const postponeDisabledReason = getPostponeDisabledReason(
    true,
    transaction.checkedAt,
    postpone.hasNextMonthBudget,
  );

  return {
    data: transaction,
    metadata: {
      itemType: 'transaction',
      cumulativeBalance: 0,
      isTemplateLinked: false,
      isPropagationLocked: false,
      canResetFromTemplate: false,
      showPostpone: true,
      isPostponeDisabled: postponeDisabledReason !== null,
      postponeDisabledReason,
      postponeTargetLabel: postpone.nextMonthLabel,
      kindIcon: getKindIcon(transaction.kind),
      allocationLabel: getAllocationLabel(transaction.kind),
      displayName: transaction.name,
      canSpread:
        transaction.budgetLineId == null &&
        transaction.kind !== 'income' &&
        transaction.amount > 0,
    },
  };
}

function mapToTableItems(
  items: BudgetItemWithBalance[],
  consumptionMap: Map<string, { consumed: number; transactionCount: number }>,
  postpone: PostponeContext,
  savingsWithdrawalOriginLabel: string,
  linkedAssets: LinkedAssets,
): (BudgetLineTableItem | TransactionTableItem)[] {
  return items.map((item) => {
    if (item.itemType === 'budget_line') {
      return createBudgetLineViewModel(
        item.item,
        consumptionMap,
        postpone,
        savingsWithdrawalOriginLabel,
        linkedAssets,
      );
    }
    return createTransactionViewModel(item.item, postpone);
  });
}

export function buildViewData(params: {
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  openingBalance?: number;
  searchText?: string;
  postpone?: PostponeContext;
  savingsWithdrawalOriginLabel?: string;
  linkedAssets?: LinkedAssets;
}): TableRowItem[] {
  const {
    budgetLines,
    transactions,
    openingBalance = 0,
    searchText,
    postpone = NO_POSTPONE_CONTEXT,
    savingsWithdrawalOriginLabel = '',
    linkedAssets = NO_LINKED_ASSETS,
  } = params;

  const consumptionMap = calculateAllConsumptions(budgetLines, transactions);
  const items = [...createDisplayItems(budgetLines, transactions)].sort(
    compareItems,
  );

  const mappedItems = mapToTableItems(
    items,
    consumptionMap,
    postpone,
    savingsWithdrawalOriginLabel,
    linkedAssets,
  );

  if (searchText) {
    const search = normalizeText(searchText);
    for (const item of mappedItems) {
      if (item.metadata.itemType !== 'budget_line') continue;
      const names = transactions
        .filter(
          (tx) =>
            tx.budgetLineId === item.data.id &&
            (normalizeText(tx.name).includes(search) ||
              String(tx.amount).includes(search)),
        )
        .map((tx) => tx.name);
      if (names.length > 0) {
        item.metadata.matchingTransactionNames = names;
      }
    }
  }

  const result = insertGroupHeaders(mappedItems);
  calculateBalancesInDisplayOrder(result, consumptionMap, openingBalance);
  return result;
}

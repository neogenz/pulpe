import {
  type Asset,
  foldForSearch,
  type Transaction,
  type BudgetLine,
  type TransactionKind,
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
import {
  ALLOCATION_LABELS,
  GROUP_LABELS,
  RECURRENCE_ORDER,
  getTransactionCountLabel,
  calculatePercentage,
  consumptionProgressMessage,
  getBudgetConsumptionState,
} from './budget-item-constants';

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

// Income, savings and expenses come one group after the other: `insertGroupHeaders` sees to it.
function compareBudgetLines(a: BudgetLine, b: BudgetLine): number {
  return (
    RECURRENCE_ORDER[a.recurrence] - RECURRENCE_ORDER[b.recurrence] ||
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    a.name.localeCompare(b.name)
  );
}

function compareTransactions(a: Transaction, b: Transaction): number {
  return (
    Date.parse(a.transactionDate) - Date.parse(b.transactionDate) ||
    a.name.localeCompare(b.name)
  );
}

function calculateBalancesInDisplayOrder(
  items: TableRowItem[],
  consumptionMap: Map<string, { consumed: number }>,
  openingBalance = 0,
): void {
  let runningBalance = openingBalance;

  items.forEach((item) => {
    if (!isDataRow(item)) return;

    const { kind, amount } = item.data;
    const consumption =
      item.metadata.itemType === 'budget_line'
        ? consumptionMap.get(item.data.id)
        : undefined;
    const effectiveAmount = consumption
      ? Math.max(amount, consumption.consumed)
      : amount;

    runningBalance += kind === 'income' ? effectiveAmount : -effectiveAmount;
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
      showPostpone: isPostponeRelevant,
      isPostponeDisabled: postponeDisabledReason !== null,
      postponeDisabledReason,
      postponeTargetLabel: postpone.nextMonthLabel,
      allocationLabel: ALLOCATION_LABELS[budgetLine.kind],
      isSpread: !!budgetLine.spreadGroupId,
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
      showPostpone: true,
      isPostponeDisabled: postponeDisabledReason !== null,
      postponeDisabledReason,
      postponeTargetLabel: postpone.nextMonthLabel,
      allocationLabel: ALLOCATION_LABELS[transaction.kind],
      canSpread: transaction.kind !== 'income' && transaction.amount > 0,
    },
  };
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
  const mappedItems = [
    ...budgetLines
      .toSorted(compareBudgetLines)
      .map((line) =>
        createBudgetLineViewModel(
          line,
          consumptionMap,
          postpone,
          savingsWithdrawalOriginLabel,
          linkedAssets,
        ),
      ),
    ...transactions
      .filter((transaction) => !transaction.budgetLineId)
      .toSorted(compareTransactions)
      .map((transaction) => createTransactionViewModel(transaction, postpone)),
  ];

  if (searchText) {
    const search = foldForSearch(searchText);
    for (const item of mappedItems) {
      if (item.metadata.itemType !== 'budget_line') continue;
      const names = transactions
        .filter(
          (tx) =>
            tx.budgetLineId === item.data.id &&
            (foldForSearch(tx.name).includes(search) ||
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

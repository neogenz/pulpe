import {
  moneyDifference,
  type TransactionKind,
  type TransactionRecurrence,
} from 'pulpe-shared';

export type BudgetConsumptionState =
  | 'no-transactions'
  | 'healthy'
  | 'near-limit'
  | 'over-budget';

export const NEAR_LIMIT_THRESHOLD = 80;
const FORCED_OVER_BUDGET_PERCENTAGE = 101;

export const ALLOCATION_LABELS: Record<TransactionKind, string> = {
  expense: 'Saisir une dépense',
  income: 'Saisir un revenu',
  saving: 'Saisir une épargne',
} as const;

const TRANSACTION_COUNT_LABELS: Record<TransactionKind, string> = {
  expense: 'dépense',
  income: 'revenu',
  saving: 'épargne',
} as const;

export const GROUP_LABELS: Record<TransactionKind, string> = {
  income: 'Revenu',
  saving: 'Épargne',
  expense: 'Dépense',
} as const;

export const RECURRENCE_ORDER: Record<TransactionRecurrence, number> = {
  fixed: 1,
  one_off: 2,
} as const;

export function getTransactionCountLabel(
  kind: TransactionKind,
  count: number,
): string {
  const label = TRANSACTION_COUNT_LABELS[kind];
  return `${count} ${label}${count > 1 ? 's' : ''}`;
}

export function calculatePercentage(
  reserved: number,
  consumed: number,
): number {
  if (reserved <= 0) return consumed > 0 ? FORCED_OVER_BUDGET_PERCENTAGE : 0;
  return Math.round((consumed / reserved) * 100);
}

export function consumptionProgressMessage(
  planned: number,
  consumed: number,
  percentage: number,
):
  | { key: 'budgetLine.exceededBy'; params: { amount: number } }
  | { key: 'budgetLine.usedPercent'; params: { percent: number } } {
  const difference = moneyDifference(consumed, planned);
  return difference > 0
    ? { key: 'budgetLine.exceededBy', params: { amount: difference } }
    : { key: 'budgetLine.usedPercent', params: { percent: percentage } };
}

export function getBudgetConsumptionState(
  percentage: number,
  hasTransactions: boolean,
  kind: TransactionKind,
  isOverBudget: boolean,
): BudgetConsumptionState {
  if (!hasTransactions) return 'no-transactions';
  if (kind !== 'expense') return 'healthy';
  if (isOverBudget) return 'over-budget';
  if (percentage >= NEAR_LIMIT_THRESHOLD) return 'near-limit';
  return 'healthy';
}

const MAX_DISPLAYED_MATCH_NAMES = 3;

export function formatMatchAnnotation(
  names: string[] | undefined,
): string | null {
  if (!names?.length) return null;
  const displayed = names.slice(0, MAX_DISPLAYED_MATCH_NAMES);
  const quoted = displayed.map((n) => `« ${n} »`).join(', ');
  const remaining = names.length - MAX_DISPLAYED_MATCH_NAMES;
  const suffix = remaining > 0 ? ` +${remaining}` : '';
  return `Contient ${quoted}${suffix}`;
}

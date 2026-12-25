import type { AssetWithValue } from '@modules/asset/domain/asset.entity';
import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type {
  BudgetTemplate,
  TemplateLine,
} from '@modules/budget-template/domain/budget-template.entity';
import type { Budget } from '@modules/budget/domain/budget.entity';
import type { SavingsGoal } from '@modules/savings-goal/domain/savings-goal.entity';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { Tables } from '../types/database.types';

/*
 * One valid entity, or one valid database row, per call. A test passes every
 * field that its assertion reads: the defaults only fill the rest.
 */

const AT = '2026-01-01T00:00:00Z';
const TIMESTAMPS = { createdAt: AT, updatedAt: AT };
const TIMESTAMP_COLUMNS = { created_at: AT, updated_at: AT };
const NO_FX_COLUMNS = {
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
};

export const aBudget = (overrides: Partial<Budget> = {}): Budget => ({
  id: 'budget-1',
  month: 1,
  year: 2026,
  description: 'January',
  userId: 'user-1',
  templateId: 'template-1',
  endingBalance: null,
  ...TIMESTAMPS,
  ...overrides,
});

export const aBudgetRow = (
  overrides: Partial<Tables<'monthly_budget'>> = {},
): Tables<'monthly_budget'> => ({
  id: 'budget-1',
  month: 1,
  year: 2026,
  description: 'January',
  user_id: 'user-1',
  template_id: 'template-1',
  ending_balance: null,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const aBudgetLine = (
  overrides: Partial<BudgetLine> = {},
): BudgetLine => ({
  id: 'line-1',
  budgetId: 'budget-1',
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  spreadGroupId: null,
  savingsWithdrawalGroupId: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  tagIds: [],
  name: 'Rent',
  amount: 100,
  kind: 'expense',
  recurrence: 'one_off',
  isManuallyAdjusted: false,
  checkedAt: null,
  ...TIMESTAMPS,
  ...overrides,
});

export const aBudgetLineRow = (
  overrides: Partial<Tables<'budget_line'>> = {},
): Tables<'budget_line'> => ({
  id: 'line-1',
  budget_id: 'budget-1',
  template_line_id: null,
  savings_goal_id: null,
  asset_id: null,
  account_id: null,
  spread_group_id: null,
  savings_withdrawal_group_id: null,
  source_savings_goal_id: null,
  source_savings_goal_name: null,
  is_savings_goal_plan_adjustment: false,
  name: 'Rent',
  amount: 'enc:100',
  kind: 'expense',
  recurrence: 'one_off',
  is_manually_adjusted: false,
  checked_at: null,
  ...NO_FX_COLUMNS,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const aTransaction = (
  overrides: Partial<Transaction> = {},
): Transaction => ({
  id: 'transaction-1',
  budgetId: 'budget-1',
  budgetLineId: null,
  accountId: null,
  assetId: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  tagIds: [],
  name: 'Groceries',
  amount: 100,
  kind: 'expense',
  transactionDate: AT,
  checkedAt: null,
  ...TIMESTAMPS,
  ...overrides,
});

export const aTransactionRow = (
  overrides: Partial<Tables<'transaction'>> = {},
): Tables<'transaction'> => ({
  id: 'transaction-1',
  budget_id: 'budget-1',
  budget_line_id: null,
  account_id: null,
  asset_id: null,
  source_savings_goal_id: null,
  source_savings_goal_name: null,
  import_fingerprint: null,
  name: 'Groceries',
  amount: 'enc:100',
  kind: 'expense',
  transaction_date: AT,
  checked_at: null,
  ...NO_FX_COLUMNS,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const aTemplate = (
  overrides: Partial<BudgetTemplate> = {},
): BudgetTemplate => ({
  id: 'template-1',
  name: 'Monthly',
  description: '',
  userId: 'user-1',
  isDefault: false,
  ...TIMESTAMPS,
  ...overrides,
});

export const aTemplateRow = (
  overrides: Partial<Tables<'template'>> = {},
): Tables<'template'> => ({
  id: 'template-1',
  name: 'Monthly',
  description: null,
  user_id: 'user-1',
  is_default: false,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const aTemplateLine = (
  overrides: Partial<TemplateLine> = {},
): TemplateLine => ({
  id: 'template-line-1',
  templateId: 'template-1',
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  tagIds: [],
  name: 'Rent',
  amount: 100,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
  ...TIMESTAMPS,
  ...overrides,
});

export const aTemplateLineRow = (
  overrides: Partial<Tables<'template_line'>> = {},
): Tables<'template_line'> => ({
  id: 'template-line-1',
  template_id: 'template-1',
  savings_goal_id: null,
  asset_id: null,
  account_id: null,
  name: 'Rent',
  amount: 'enc:100',
  kind: 'expense',
  recurrence: 'fixed',
  description: null,
  ...NO_FX_COLUMNS,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const aSavingsGoal = (
  overrides: Partial<SavingsGoal> = {},
): SavingsGoal => ({
  id: 'goal-1',
  userId: 'user-1',
  name: 'Holidays',
  startDate: null,
  targetAmount: 1200,
  targetDate: '2026-12-31',
  status: 'ACTIVE',
  ...TIMESTAMPS,
  ...overrides,
});

export const aSavingsGoalRow = (
  overrides: Partial<Tables<'savings_goal'>> = {},
): Tables<'savings_goal'> => ({
  id: 'goal-1',
  user_id: 'user-1',
  name: 'Holidays',
  start_date: null,
  target_amount: 'enc:1200',
  target_date: '2026-12-31',
  initial_amount: null,
  balance_revision: 0,
  priority: null,
  status: 'ACTIVE',
  original_target_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

export const anAsset = (
  overrides: Partial<AssetWithValue> = {},
): AssetWithValue => ({
  id: 'asset-1',
  categoryId: 'category-1',
  name: 'Current account',
  currency: 'CHF',
  direction: 'own',
  inPulpe: false,
  separatedFromBudget: false,
  archivedAt: null,
  recordedValue: 0,
  latestRecordedAt: AT,
  ...overrides,
});

export const anAssetRow = (
  overrides: Partial<Tables<'asset'>> = {},
): Tables<'asset'> => ({
  id: 'asset-1',
  user_id: 'user-1',
  category_id: 'category-1',
  name: 'Current account',
  currency: 'CHF',
  direction: 'own',
  in_pulpe: false,
  separated_from_budget: false,
  holding_account_id: null,
  suggestion_dismissed_at: null,
  archived_at: null,
  ...TIMESTAMP_COLUMNS,
  ...overrides,
});

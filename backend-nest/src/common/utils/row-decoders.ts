import type { BudgetLine } from '@modules/budget-line/domain/budget-line.entity';
import type { TemplateLine } from '@modules/budget-template/domain/budget-template.entity';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { Tables } from '../../types/database.types';
import { fxFromRow } from './currency-metadata.mapper';

/** What `EncryptionPort.decryptRowAmountFields` returns for a row of `Table`. */
type DecryptedRow<
  Table extends 'budget_line' | 'template_line' | 'transaction',
> = Omit<Tables<Table>, 'amount' | 'original_amount'> & {
  amount: number;
  original_amount: number | null;
};
type TagLinks = readonly { tag_id: string }[];

const tagIdsOf = (links: TagLinks | undefined): string[] =>
  (links ?? []).map((link) => link.tag_id);

/*
 * One decoder per table, from the decrypted row to the shape the API answers.
 * Fields are listed by hand: a generic camelCase would expose internal columns
 * such as `import_fingerprint`. The `WithoutTags` variants are for reads that
 * do not join the tags, so that they never answer a false "no tags".
 */

export function toBudgetLineWithoutTags(
  row: DecryptedRow<'budget_line'>,
): Omit<BudgetLine, 'tagIds'> {
  return {
    id: row.id,
    budgetId: row.budget_id,
    templateLineId: row.template_line_id,
    savingsGoalId: row.savings_goal_id,
    assetId: row.asset_id,
    accountId: row.account_id,
    spreadGroupId: row.spread_group_id,
    savingsWithdrawalGroupId: row.savings_withdrawal_group_id,
    sourceSavingsGoalId: row.source_savings_goal_id,
    sourceSavingsGoalName: row.source_savings_goal_name,
    name: row.name,
    amount: row.amount,
    kind: row.kind,
    recurrence: row.recurrence,
    isManuallyAdjusted: row.is_manually_adjusted,
    checkedAt: row.checked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...fxFromRow(row),
  };
}

export const toBudgetLine = (
  row: DecryptedRow<'budget_line'> & { budget_line_tag?: TagLinks },
): BudgetLine => ({
  ...toBudgetLineWithoutTags(row),
  tagIds: tagIdsOf(row.budget_line_tag),
});

export function toTransactionWithoutTags(
  row: DecryptedRow<'transaction'>,
): Omit<Transaction, 'tagIds'> {
  return {
    id: row.id,
    budgetId: row.budget_id,
    budgetLineId: row.budget_line_id,
    accountId: row.account_id,
    assetId: row.asset_id,
    sourceSavingsGoalId: row.source_savings_goal_id,
    sourceSavingsGoalName: row.source_savings_goal_name,
    name: row.name,
    amount: row.amount,
    kind: row.kind,
    transactionDate: row.transaction_date,
    checkedAt: row.checked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...fxFromRow(row),
  };
}

export const toTransaction = (
  row: DecryptedRow<'transaction'> & { transaction_tag?: TagLinks },
): Transaction => ({
  ...toTransactionWithoutTags(row),
  tagIds: tagIdsOf(row.transaction_tag),
});

export function toTemplateLineWithoutTags(
  row: DecryptedRow<'template_line'>,
): Omit<TemplateLine, 'tagIds'> {
  return {
    id: row.id,
    templateId: row.template_id,
    savingsGoalId: row.savings_goal_id,
    assetId: row.asset_id,
    accountId: row.account_id,
    name: row.name,
    amount: row.amount,
    kind: row.kind,
    recurrence: row.recurrence,
    description: row.description ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...fxFromRow(row),
  };
}

export const toTemplateLine = (
  row: DecryptedRow<'template_line'> & { template_line_tag?: TagLinks },
): TemplateLine => ({
  ...toTemplateLineWithoutTags(row),
  tagIds: tagIdsOf(row.template_line_tag),
});

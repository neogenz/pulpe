import { describe, expect, it } from 'bun:test';
import type { Tables } from '../../types/database.types';
import {
  toBudgetLine,
  toBudgetLineWithoutTags,
  toTemplateLine,
  toTransaction,
  toTransactionWithoutTags,
} from './row-decoders';

type Decrypted<Row> = Omit<Row, 'amount' | 'original_amount'> & {
  amount: number;
  original_amount: number | null;
};

const at = '2026-01-05T00:00:00Z';
const fx = {
  original_amount: 47,
  original_currency: 'EUR',
  target_currency: 'CHF',
  exchange_rate: 0.94,
};
const noFx = {
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
};

const lineRow: Decrypted<Tables<'budget_line'>> = {
  id: 'line',
  budget_id: 'budget',
  template_line_id: 'template-line',
  savings_goal_id: 'goal',
  asset_id: 'asset',
  account_id: 'account',
  spread_group_id: 'spread',
  savings_withdrawal_group_id: 'pair',
  source_savings_goal_id: null,
  source_savings_goal_name: 'Vacances',
  is_savings_goal_plan_adjustment: true,
  name: 'Prime assurance',
  amount: 50,
  kind: 'expense',
  recurrence: 'one_off',
  is_manually_adjusted: false,
  checked_at: null,
  created_at: at,
  updated_at: at,
  ...fx,
};
const transactionRow: Decrypted<Tables<'transaction'>> = {
  id: 'tx',
  budget_id: 'budget',
  budget_line_id: null,
  account_id: 'account',
  asset_id: 'asset',
  source_savings_goal_id: 'goal',
  source_savings_goal_name: 'Vacances',
  import_fingerprint: 'fingerprint',
  name: 'Salaire',
  amount: 50,
  kind: 'income',
  transaction_date: at,
  checked_at: at,
  created_at: at,
  updated_at: at,
  ...noFx,
};
const templateLineRow: Decrypted<Tables<'template_line'>> = {
  id: 'template-line',
  template_id: 'template',
  savings_goal_id: null,
  asset_id: null,
  account_id: null,
  name: 'Loyer',
  amount: 50,
  kind: 'expense',
  recurrence: 'fixed',
  description: null,
  created_at: at,
  updated_at: at,
  ...noFx,
};

/** What a client receives: JSON drops the keys left undefined. */
const sent = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('row decoders', () => {
  it('answers every field of a prévision, and no internal column', () => {
    expect(
      sent(toBudgetLine({ ...lineRow, budget_line_tag: [{ tag_id: 'tag' }] })),
    ).toEqual({
      id: 'line',
      budgetId: 'budget',
      templateLineId: 'template-line',
      savingsGoalId: 'goal',
      assetId: 'asset',
      accountId: 'account',
      spreadGroupId: 'spread',
      savingsWithdrawalGroupId: 'pair',
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: 'Vacances',
      name: 'Prime assurance',
      amount: 50,
      kind: 'expense',
      recurrence: 'one_off',
      isManuallyAdjusted: false,
      checkedAt: null,
      createdAt: at,
      updatedAt: at,
      originalAmount: 47,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.94,
      tagIds: ['tag'],
    });
  });

  it('answers every field of a movement, without the FX keys when there is no conversion', () => {
    expect(sent(toTransaction(transactionRow))).toEqual({
      id: 'tx',
      budgetId: 'budget',
      budgetLineId: null,
      accountId: 'account',
      assetId: 'asset',
      sourceSavingsGoalId: 'goal',
      sourceSavingsGoalName: 'Vacances',
      name: 'Salaire',
      amount: 50,
      kind: 'income',
      transactionDate: at,
      checkedAt: at,
      createdAt: at,
      updatedAt: at,
      tagIds: [],
    });
  });

  it('answers every field of a template line, an empty description included', () => {
    expect(
      sent(
        toTemplateLine({
          ...templateLineRow,
          template_line_tag: [{ tag_id: 'tag' }],
        }),
      ),
    ).toEqual({
      id: 'template-line',
      templateId: 'template',
      savingsGoalId: null,
      assetId: null,
      accountId: null,
      name: 'Loyer',
      amount: 50,
      kind: 'expense',
      recurrence: 'fixed',
      description: '',
      createdAt: at,
      updatedAt: at,
      tagIds: ['tag'],
    });
  });

  it('never claims "no tags" for a read that did not join them', () => {
    expect(toBudgetLineWithoutTags(lineRow)).not.toHaveProperty('tagIds');
    expect(toTransactionWithoutTags(transactionRow)).not.toHaveProperty(
      'tagIds',
    );
  });
});

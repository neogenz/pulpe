/**
 * PUL-18 tag history data path against local Supabase.
 *
 * Amount columns stay opaque (`enc:N`) in Postgres and are decoded only by the
 * repository encryption port. The AES round-trip itself is covered by the
 * encryption integration suite; this suite proves RLS, direct junctions,
 * expense-only filtering, missing periods and multi-tag counting together.
 */
import { beforeAll, expect, it } from 'bun:test';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import { createMockPinoLogger } from '@/test/test-mocks';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseTagRepository } from './infrastructure/persistence/supabase-tag.repository';
import { GetTagHistoryUseCase } from './application/get-tag-history.use-case';

const logger = createMockPinoLogger();
const tagAId = crypto.randomUUID();
const secondTagAId = crypto.randomUUID();

describeWithDatabase('PUL-18 tag history data path', (db) => {
  const encryption = fakeEncryption();

  let userA: DatabaseUser;
  let userB: DatabaseUser;

  function historyUseCaseFor({ authUser, provider }: DatabaseUser) {
    const repository = new SupabaseTagRepository(provider, encryption);
    return {
      useCase: new GetTagHistoryUseCase(repository, logger),
      authUser,
    };
  }

  async function seedHistory(): Promise<void> {
    const templateId = crypto.randomUUID();
    const novemberBudgetId = crypto.randomUUID();
    const januaryBudgetId = crypto.randomUUID();
    const novemberLineId = crypto.randomUUID();
    const incomeLineId = crypto.randomUUID();
    const januaryLineId = crypto.randomUUID();
    const untaggedLineId = crypto.randomUUID();
    const novemberTransactionId = crypto.randomUUID();
    const januaryTransactionId = crypto.randomUUID();
    const savingTransactionId = crypto.randomUUID();

    await ok(
      db.admin.from('template').insert({
        id: templateId,
        user_id: userA.id,
        name: 'Historique tags',
        is_default: false,
      }),
    );

    await ok(
      db.admin.from('tag').insert([
        { id: tagAId, user_id: userA.id, name: 'Voyage' },
        { id: secondTagAId, user_id: userA.id, name: 'Long courrier' },
      ]),
    );

    await ok(
      db.admin.from('monthly_budget').insert([
        {
          id: novemberBudgetId,
          user_id: userA.id,
          template_id: templateId,
          month: 11,
          year: 2026,
          description: '',
        },
        {
          id: januaryBudgetId,
          user_id: userA.id,
          template_id: templateId,
          month: 1,
          year: 2027,
          description: '',
        },
      ]),
    );

    const baseLine = {
      recurrence: 'one_off' as const,
      is_manually_adjusted: false,
    };
    await ok(
      db.admin.from('budget_line').insert([
        {
          ...baseLine,
          id: novemberLineId,
          budget_id: novemberBudgetId,
          name: 'Train',
          amount: 'enc:100',
          kind: 'expense',
        },
        {
          ...baseLine,
          id: incomeLineId,
          budget_id: novemberBudgetId,
          name: 'Remboursement',
          amount: 'enc:999',
          kind: 'income',
        },
        {
          ...baseLine,
          id: januaryLineId,
          budget_id: januaryBudgetId,
          name: 'Hôtel',
          amount: 'enc:50',
          kind: 'expense',
        },
        {
          ...baseLine,
          id: untaggedLineId,
          budget_id: januaryBudgetId,
          name: 'Non tagué',
          amount: 'enc:888',
          kind: 'expense',
        },
      ]),
    );

    await ok(
      db.admin.from('transaction').insert([
        {
          id: novemberTransactionId,
          budget_id: novemberBudgetId,
          name: 'Billet',
          amount: 'enc:75',
          kind: 'expense',
          transaction_date: '2026-11-10',
        },
        {
          id: januaryTransactionId,
          budget_id: januaryBudgetId,
          name: 'Nuit',
          amount: 'enc:200',
          kind: 'expense',
          transaction_date: '2027-01-10',
        },
        {
          id: savingTransactionId,
          budget_id: januaryBudgetId,
          name: 'Épargne',
          amount: 'enc:999',
          kind: 'saving',
          transaction_date: '2027-01-11',
        },
      ]),
    );

    await ok(
      db.admin.from('budget_line_tag').insert([
        { budget_line_id: novemberLineId, tag_id: tagAId },
        { budget_line_id: novemberLineId, tag_id: secondTagAId },
        { budget_line_id: incomeLineId, tag_id: tagAId },
        { budget_line_id: januaryLineId, tag_id: tagAId },
      ]),
    );

    await ok(
      db.admin.from('transaction_tag').insert([
        { transaction_id: novemberTransactionId, tag_id: tagAId },
        { transaction_id: januaryTransactionId, tag_id: tagAId },
        { transaction_id: savingTransactionId, tag_id: tagAId },
      ]),
    );
  }

  beforeAll(async () => {
    userA = await db.user();
    userB = await db.user();
    await seedHistory();
  });

  it('returns decrypted direct expense contributions with a zero-filled gap', async () => {
    const { useCase, authUser } = historyUseCaseFor(userA);

    const history = await useCase.execute(
      tagAId,
      { months: 3, endMonth: 1, endYear: 2027 },
      authUser,
    );

    expect(history.periods).toEqual([
      { month: 11, year: 2026, plannedAmount: 100, actualAmount: 75 },
      { month: 12, year: 2026, plannedAmount: 0, actualAmount: 0 },
      { month: 1, year: 2027, plannedAmount: 50, actualAmount: 200 },
    ]);
    expect(history.totalPlanned).toBe(150);
    expect(history.totalActual).toBe(275);
    expect(history.monthlyAverageActual).toBeCloseTo(275 / 3);
    expect(history.actualToPlannedPercent).toBeCloseTo((275 / 150) * 100);
  });

  it('counts one multi-tag item once in each requested tag history', async () => {
    const { useCase, authUser } = historyUseCaseFor(userA);

    const history = await useCase.execute(
      secondTagAId,
      { months: 3, endMonth: 1, endYear: 2027 },
      authUser,
    );

    expect(history.totalPlanned).toBe(100);
    expect(history.totalActual).toBe(0);
  });

  it('returns TAG_NOT_FOUND without reading a foreign tag history', async () => {
    const { useCase, authUser } = historyUseCaseFor(userB);

    await expect(
      useCase.execute(
        tagAId,
        { months: 3, endMonth: 1, endYear: 2027 },
        authUser,
      ),
    ).rejects.toMatchObject({ code: ERROR_DEFINITIONS.TAG_NOT_FOUND.code });
  });
});

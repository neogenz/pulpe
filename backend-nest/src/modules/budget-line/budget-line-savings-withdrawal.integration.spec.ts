import { beforeAll, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { describeWithDatabase, ok } from '@/test/integration-harness';
import { writeKeyEncryption } from '@/test/fake-encryption';
import { createMockPinoLogger } from '@/test/test-mocks';
import { SupabaseBudgetLineRepository } from './infrastructure/persistence/supabase-budget-line.repository';
import { ClientKeyAlreadyUsedError } from './domain/client-key-already-used.error';
import type { SavingsWithdrawalPairInputs } from './domain/budget-line.entity';

const logger = createMockPinoLogger();

/**
 * PUL-292 — the constraint-guarded seams of the savings-withdrawal pair,
 * end-to-end against real local Supabase. Unlike PUL-17 there is no RPC: the
 * atomicity AND the idempotency both hang on PostgREST/Postgres behavior the
 * unit suites can only mock —
 *  1. a multi-row INSERT is one statement → all-or-nothing (a failing saving
 *     side must roll back the income side);
 *  2. the partial UNIQUE index `(savings_withdrawal_group_id, kind)` fires a
 *     real 23505 whose shape the repository translates into the typed
 *     `ClientKeyAlreadyUsedError` the use case replays on — if
 *     supabase-js surfaced the constraint name elsewhere, detection would
 *     silently miss → 500 instead of replay → duplicate-on-retry resurrects;
 *  3. under REAL concurrency, exactly one of two same-key inserts commits;
 *  4. the grouped DELETE scopes (`pair` / `repayment`) remove exactly the
 *     intended sides in one statement.
 */
describeWithDatabase(
  'Savings withdrawal pair — constraint seams (local Supabase)',
  (db) => {
    let repository: SupabaseBudgetLineRepository;
    const templateId = randomUUID();
    const budgetJulyId = randomUUID();
    const budgetAugustId = randomUUID();

    const makePairInputs = (
      savingBudgetId: string = budgetAugustId,
    ): SavingsWithdrawalPairInputs => ({
      income: {
        budgetId: budgetJulyId,
        name: 'Mon épargne',
        amount: 280,
        kind: 'income',
        recurrence: 'one_off',
        savingsGoalId: null,
        originalAmount: null,
        originalCurrency: null,
        targetCurrency: null,
        exchangeRate: null,
      },
      saving: {
        budgetId: savingBudgetId,
        name: 'Remettre sur ton épargne',
        amount: 280,
        kind: 'saving',
        recurrence: 'one_off',
        savingsGoalId: null,
        originalAmount: null,
        originalCurrency: null,
        targetCurrency: null,
        exchangeRate: null,
      },
    });

    const countGroupRows = async (groupId: string): Promise<number> => {
      const { count } = await db.admin
        .from('budget_line')
        .select('id', { count: 'exact', head: true })
        .eq('savings_withdrawal_group_id', groupId);
      return count ?? 0;
    };

    beforeAll(async () => {
      const user = await db.user();

      await ok(
        db.admin.from('template').insert({
          id: templateId,
          user_id: user.id,
          name: 'Savings Withdrawal Template',
          is_default: true,
        }),
      );
      await ok(
        db.admin.from('monthly_budget').insert([
          {
            id: budgetJulyId,
            user_id: user.id,
            template_id: templateId,
            month: 7,
            year: 2026,
            description: 'Savings Withdrawal July',
          },
          {
            id: budgetAugustId,
            user_id: user.id,
            template_id: templateId,
            month: 8,
            year: 2026,
            description: 'Savings Withdrawal August',
          },
        ]),
      );

      repository = new SupabaseBudgetLineRepository(
        user.provider,
        writeKeyEncryption(),
        logger,
      );
    });

    it('creates the pair atomically: income on M and saving on M+1 share the group', async () => {
      const groupId = randomUUID();
      const lines = await repository.createSavingsWithdrawalPair(
        groupId,
        makePairInputs(),
      );

      expect(lines).toHaveLength(2);
      const kinds = lines.map((line) => line.kind).sort();
      expect(kinds).toEqual(['income', 'saving']);
      expect(
        lines.every((line) => line.savingsWithdrawalGroupId === groupId),
      ).toBe(true);
      expect(await countGroupRows(groupId)).toBe(2);
    });

    it('rolls back the WHOLE pair when the saving side cannot be inserted', async () => {
      const groupId = randomUUID();
      const inputs = makePairInputs(randomUUID());

      await expect(
        repository.createSavingsWithdrawalPair(groupId, inputs),
      ).rejects.toThrow();
      expect(await countGroupRows(groupId)).toBe(0);
    });

    it('translates the real 23505 unique-index violation into the typed pair-exists error', async () => {
      const groupId = randomUUID();
      await repository.createSavingsWithdrawalPair(groupId, makePairInputs());

      await expect(
        repository.createSavingsWithdrawalPair(groupId, makePairInputs()),
      ).rejects.toBeInstanceOf(ClientKeyAlreadyUsedError);
      expect(await countGroupRows(groupId)).toBe(2);
    });

    it('lets exactly one of two concurrent same-key pair inserts commit', async () => {
      const groupId = randomUUID();
      const results = await Promise.allSettled([
        repository.createSavingsWithdrawalPair(groupId, makePairInputs()),
        repository.createSavingsWithdrawalPair(groupId, makePairInputs()),
      ]);

      const winners = results.filter((r) => r.status === 'fulfilled');
      const losers = results.filter((r) => r.status === 'rejected');
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect((losers[0] as PromiseRejectedResult).reason).toBeInstanceOf(
        ClientKeyAlreadyUsedError,
      );
      expect(await countGroupRows(groupId)).toBe(2);
    });

    it('deletes only the M+1 saving for scope repayment, the income keeps its group id', async () => {
      const groupId = randomUUID();
      await repository.createSavingsWithdrawalPair(groupId, makePairInputs());

      await repository.deleteSavingsWithdrawalGroup(groupId, 'repayment');

      const remaining =
        await repository.findBySavingsWithdrawalGroupId(groupId);
      expect(remaining).toHaveLength(1);
      expect(remaining[0].kind).toBe('income');
      expect(remaining[0].savingsWithdrawalGroupId).toBe(groupId);
    });

    it('deletes both lines for scope pair', async () => {
      const groupId = randomUUID();
      await repository.createSavingsWithdrawalPair(groupId, makePairInputs());

      await repository.deleteSavingsWithdrawalGroup(groupId, 'pair');

      expect(await countGroupRows(groupId)).toBe(0);
    });
  },
);

/**
 * PUL-285 CA5, PUL-313 — release_savings_goal_lines on the real local Postgres.
 *   - freeze: unlinks the requested future lines and flags them
 *     is_manually_adjusted (RG-001 shield); the prévision survives.
 *   - remove: deletes the lines; attached transactions become free
 *     (FK ON DELETE SET NULL).
 *   - CA9 guards: checked, manually adjusted, past-period and foreign lines
 *     are refused with a full rollback (nothing partially applied).
 */
import { describe, expect, it } from 'bun:test';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import {
  describeWithDatabase,
  type DatabaseUser,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { UpdateSavingsGoalUseCase } from './application/update-savings-goal.use-case';
import { SupabaseSavingsGoalRepository } from './infrastructure/persistence/supabase-savings-goal.repository';

const logger = createMockPinoLogger();

// Budgets are seeded in 2099; month 4 is "past", months >= 5 are current/future.
const MIN_PERIOD_INDEX = 2099 * 12 + 5;
// A goal ending in June 2099 releases its lines from July on.
const AFTER_TARGET_PERIOD_INDEX = 2099 * 12 + 7;

interface SeededGoal {
  user: DatabaseUser;
  goalId: string;
  budgetIdByMonth: Map<number, string>;
}

describeWithDatabase(
  'stopping the generation of a savings goal (RPC integration)',
  (db) => {
    const encryption = fakeEncryption();

    function updateUseCaseFor({ authUser, provider }: DatabaseUser) {
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);
      return {
        useCase: new UpdateSavingsGoalUseCase(
          repo,
          doubleOf<RecalculateBudgetBalancesUseCase>({
            recalculate: async () => [],
          }),
          logger,
        ),
        repo,
        authUser,
      };
    }

    async function seedGoalWithBudgets(months: number[]): Promise<SeededGoal> {
      const user = await db.user();

      const templateId = crypto.randomUUID();
      const goalId = crypto.randomUUID();
      await db.admin.from('template').insert({
        id: templateId,
        user_id: user.id,
        name: 'T',
        is_default: false,
      });
      await db.admin.from('savings_goal').insert({
        id: goalId,
        user_id: user.id,
        name: 'Maison',
        target_amount: 'enc',
        target_date: '2099-12-01',
        status: 'PAUSED',
      });

      const budgetIdByMonth = new Map<number, string>();
      await db.admin.from('monthly_budget').insert(
        months.map((month) => {
          const id = crypto.randomUUID();
          budgetIdByMonth.set(month, id);
          return {
            id,
            user_id: user.id,
            template_id: templateId,
            month,
            year: 2099,
            description: '',
          };
        }),
      );

      return { user, goalId, budgetIdByMonth };
    }

    async function seedLinkedLine(
      seed: SeededGoal,
      month: number,
      options: { checkedAt?: string; isManuallyAdjusted?: boolean } = {},
    ): Promise<string> {
      const id = crypto.randomUUID();
      await db.admin.from('budget_line').insert({
        id,
        budget_id: seed.budgetIdByMonth.get(month)!,
        name: 'Épargne',
        amount: 'enc',
        kind: 'saving',
        recurrence: 'fixed',
        savings_goal_id: seed.goalId,
        is_manually_adjusted: options.isManuallyAdjusted ?? false,
        checked_at: options.checkedAt ?? null,
      });
      return id;
    }

    describe('PUL-285 — stopping a goal', () => {
      it('freeze unlinks the future lines and shields them from RG-001', async () => {
        const seed = await seedGoalWithBudgets([6, 7]);
        const lineJune = await seedLinkedLine(seed, 6);
        const lineJuly = await seedLinkedLine(seed, 7);

        const { data, error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [lineJune, lineJuly],
            p_min_period_index: MIN_PERIOD_INDEX,
          },
        );

        expect(error).toBeNull();
        expect(data).toMatchObject({
          affected_line_ids: expect.arrayContaining([lineJune, lineJuly]),
          touched_budget_ids: expect.arrayContaining([
            ...seed.budgetIdByMonth.values(),
          ]),
        });

        const { data: lines } = await db.admin
          .from('budget_line')
          .select('id, savings_goal_id, is_manually_adjusted')
          .in('id', [lineJune, lineJuly]);
        expect(lines?.length).toBe(2);
        for (const line of lines ?? []) {
          expect(line.savings_goal_id).toBeNull();
          expect(line.is_manually_adjusted).toBe(true);
        }
      });

      it('remove deletes the future lines and frees their transactions', async () => {
        const seed = await seedGoalWithBudgets([6]);
        const lineId = await seedLinkedLine(seed, 6);
        const transactionId = crypto.randomUUID();
        const { error: transactionSeedError } = await db.admin
          .from('transaction')
          .insert({
            id: transactionId,
            budget_id: seed.budgetIdByMonth.get(6)!,
            budget_line_id: lineId,
            name: 'Virement épargne',
            amount: 'enc',
            kind: 'saving',
            transaction_date: '2099-06-05T00:00:00Z',
          });
        expect(transactionSeedError).toBeNull();

        const { data, error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'remove',
            p_budget_line_ids: [lineId],
            p_min_period_index: MIN_PERIOD_INDEX,
          },
        );

        expect(error).toBeNull();
        expect(data).toMatchObject({ affected_line_ids: [lineId] });

        const { data: removedLine } = await db.admin
          .from('budget_line')
          .select('id')
          .eq('id', lineId);
        expect(removedLine?.length).toBe(0);

        const { data: freedTransaction } = await db.admin
          .from('transaction')
          .select('budget_line_id')
          .eq('id', transactionId)
          .single();
        expect(freedTransaction?.budget_line_id).toBeNull();
      });

      it.each([
        ['checked', { checkedAt: '2099-06-01T00:00:00Z' }, 6],
        ['manually adjusted', { isManuallyAdjusted: true }, 6],
        ['past-period', {}, 4],
      ] as const)(
        'refuses a %s line and rolls back the whole batch',
        async (_label, options, month) => {
          const seed = await seedGoalWithBudgets([4, 6, 7]);
          const eligibleLine = await seedLinkedLine(seed, 7);
          const ineligibleLine = await seedLinkedLine(seed, month, options);

          const { error } = await seed.user.client.rpc(
            'release_savings_goal_lines',
            {
              p_goal_id: seed.goalId,
              p_mode: 'remove',
              p_budget_line_ids: [eligibleLine, ineligibleLine],
              p_min_period_index: MIN_PERIOD_INDEX,
            },
          );

          expect(error?.message ?? '').toContain(
            'Savings goal release conflict',
          );

          const { data: untouched } = await db.admin
            .from('budget_line')
            .select('id, savings_goal_id')
            .in('id', [eligibleLine, ineligibleLine]);
          expect(untouched?.length).toBe(2);
          for (const line of untouched ?? []) {
            expect(line.savings_goal_id).toBe(seed.goalId);
          }
        },
      );

      it('refuses a foreign goal and a line not linked to the goal', async () => {
        const seed = await seedGoalWithBudgets([6]);
        const attacker = await db.user();

        const lineId = await seedLinkedLine(seed, 6);

        const { error: foreignGoalError } = await attacker.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [lineId],
            p_min_period_index: MIN_PERIOD_INDEX,
          },
        );
        expect(foreignGoalError?.message ?? '').toContain(
          'Savings goal access denied',
        );

        const { error: notLinkedError } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [crypto.randomUUID()],
            p_min_period_index: MIN_PERIOD_INDEX,
          },
        );
        expect(notLinkedError?.message ?? '').toContain(
          'Savings goal line not linked',
        );
      });
    });

    describe('PUL-313 — bringing the target date forward', () => {
      const targetDate = '2099-06-15';
      const expectedTargetDate = '2099-12-01';

      it('freezes the exact post-deadline candidates and patches the goal atomically', async () => {
        const seed = await seedGoalWithBudgets([4, 6, 7, 8]);
        const metadataUpdate = await db.admin.auth.admin.updateUserById(
          seed.user.id,
          {
            user_metadata: { payDayOfMonth: 27 },
          },
        );
        expect(metadataUpdate.error).toBeNull();
        const past = await seedLinkedLine(seed, 4);
        const atTarget = await seedLinkedLine(seed, 6);
        const candidate = await seedLinkedLine(seed, 7);
        const checked = await seedLinkedLine(seed, 7, {
          checkedAt: '2099-07-01T00:00:00Z',
        });
        const adjusted = await seedLinkedLine(seed, 8, {
          isManuallyAdjusted: true,
        });

        const { data, error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [candidate],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: expectedTargetDate,
            p_goal_patch: {
              name: 'Maison proche',
              target_amount: 'enc:4000',
              target_date: targetDate,
            },
          },
        );

        expect(error).toBeNull();
        expect(data).toMatchObject({
          affected_line_ids: [candidate],
          touched_budget_ids: [seed.budgetIdByMonth.get(7)!],
          goal: {
            id: seed.goalId,
            name: 'Maison proche',
            target_amount: 'enc:4000',
            target_date: targetDate,
          },
        });

        const { data: lines } = await db.admin
          .from('budget_line')
          .select('id, savings_goal_id, is_manually_adjusted')
          .in('id', [past, atTarget, candidate, checked, adjusted]);
        const byId = new Map((lines ?? []).map((line) => [line.id, line]));
        expect(byId.get(candidate)).toMatchObject({
          savings_goal_id: null,
          is_manually_adjusted: true,
        });
        for (const id of [past, atTarget, checked, adjusted]) {
          expect(byId.get(id)?.savings_goal_id).toBe(seed.goalId);
        }
      });

      it('removes candidates and frees their transactions in the same goal patch', async () => {
        const seed = await seedGoalWithBudgets([7]);
        const candidate = await seedLinkedLine(seed, 7);
        const transactionId = crypto.randomUUID();
        await db.admin.from('transaction').insert({
          id: transactionId,
          budget_id: seed.budgetIdByMonth.get(7)!,
          budget_line_id: candidate,
          name: 'Virement épargne',
          amount: 'enc',
          kind: 'saving',
          transaction_date: '2099-07-05T00:00:00Z',
        });

        const { error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'remove',
            p_budget_line_ids: [candidate],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: expectedTargetDate,
            p_goal_patch: { target_date: targetDate },
          },
        );

        expect(error).toBeNull();
        const removed = await db.admin
          .from('budget_line')
          .select('id')
          .eq('id', candidate);
        expect(removed.data).toEqual([]);
        const transaction = await db.admin
          .from('transaction')
          .select('budget_line_id')
          .eq('id', transactionId)
          .single();
        expect(transaction.data?.budget_line_id).toBeNull();
        const goal = await db.admin
          .from('savings_goal')
          .select('target_date')
          .eq('id', seed.goalId)
          .single();
        expect(goal.data?.target_date).toBe(targetDate);
      });

      it('rolls back date and lines when the candidate set drifted', async () => {
        const seed = await seedGoalWithBudgets([7, 8]);
        const confirmed = await seedLinkedLine(seed, 7);
        const appearedAfterPreview = await seedLinkedLine(seed, 8);

        const { error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'remove',
            p_budget_line_ids: [confirmed],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: expectedTargetDate,
            p_goal_patch: { target_date: targetDate },
          },
        );

        expect(error?.message ?? '').toContain('Savings goal release conflict');
        const lines = await db.admin
          .from('budget_line')
          .select('id')
          .in('id', [confirmed, appearedAfterPreview]);
        expect(lines.data).toHaveLength(2);
        const goal = await db.admin
          .from('savings_goal')
          .select('target_date')
          .eq('id', seed.goalId)
          .single();
        expect(goal.data?.target_date).toBe('2099-12-01');
      });

      it('serializes an empty-preview deadline advance in both commit orders through the use case', async () => {
        const linkFirst = await seedGoalWithBudgets([7]);
        const linkFirstUseCase = updateUseCaseFor(linkFirst.user);
        const findLedger = linkFirstUseCase.repo.findLedger.bind(
          linkFirstUseCase.repo,
        );
        let releasePreview!: () => void;
        const previewReleased = new Promise<void>((resolve) => {
          releasePreview = resolve;
        });
        let previewRead!: () => void;
        const previewWasRead = new Promise<void>((resolve) => {
          previewRead = resolve;
        });
        linkFirstUseCase.repo.findLedger = async (goalId) => {
          const ledger = await findLedger(goalId);
          previewRead();
          await previewReleased;
          return ledger;
        };

        const advanceAfterPreview = linkFirstUseCase.useCase.execute(
          linkFirst.goalId,
          { targetDate },
          linkFirstUseCase.authUser,
        );
        await previewWasRead;
        const concurrentLineId = crypto.randomUUID();
        const linkBeforeRpc = await db.admin.from('budget_line').insert({
          id: concurrentLineId,
          budget_id: linkFirst.budgetIdByMonth.get(7)!,
          name: 'Épargne concurrente',
          amount: 'enc',
          kind: 'saving',
          recurrence: 'fixed',
          savings_goal_id: linkFirst.goalId,
        });
        expect(linkBeforeRpc.error).toBeNull();
        releasePreview();
        await expect(advanceAfterPreview).rejects.toMatchObject({
          code: 'ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT',
        });

        const unchangedGoal = await db.admin
          .from('savings_goal')
          .select('target_date')
          .eq('id', linkFirst.goalId)
          .single();
        expect(unchangedGoal.data?.target_date).toBe(expectedTargetDate);

        const deadlineFirst = await seedGoalWithBudgets([7]);
        const deadlineFirstUseCase = updateUseCaseFor(deadlineFirst.user);
        await deadlineFirstUseCase.useCase.execute(
          deadlineFirst.goalId,
          { targetDate },
          deadlineFirstUseCase.authUser,
        );
        const linkAfterRpc = await db.admin.from('budget_line').insert({
          id: crypto.randomUUID(),
          budget_id: deadlineFirst.budgetIdByMonth.get(7)!,
          name: 'Épargne trop tardive',
          amount: 'enc',
          kind: 'saving',
          recurrence: 'fixed',
          savings_goal_id: deadlineFirst.goalId,
        });
        expect(linkAfterRpc.error?.message ?? '').toContain(
          'Savings goal line outside target horizon',
        );
      });

      it('orders an ordinary open-to-dated patch before a later link', async () => {
        const seed = await seedGoalWithBudgets([7]);
        await db.admin
          .from('savings_goal')
          .update({ target_date: null })
          .eq('id', seed.goalId);
        const { useCase, authUser } = updateUseCaseFor(seed.user);

        await useCase.execute(seed.goalId, { targetDate }, authUser);
        const lateLink = await db.admin.from('budget_line').insert({
          id: crypto.randomUUID(),
          budget_id: seed.budgetIdByMonth.get(7)!,
          name: 'Épargne après datation',
          amount: 'enc',
          kind: 'saving',
          recurrence: 'fixed',
          savings_goal_id: seed.goalId,
        });

        expect(lateLink.error?.message ?? '').toContain(
          'Savings goal line outside target horizon',
        );
      });

      it('enforces the horizon only when a budget-line link changes', async () => {
        const seed = await seedGoalWithBudgets([6, 7]);
        const existingLateLine = await seedLinkedLine(seed, 7);
        const { error: targetUpdateError } = await db.admin
          .from('savings_goal')
          .update({ target_date: '2099-06-01' })
          .eq('id', seed.goalId);
        expect(targetUpdateError).toBeNull();

        const inHorizonLine = await seedLinkedLine(seed, 6);
        const inHorizon = await db.admin
          .from('budget_line')
          .select('id')
          .eq('id', inHorizonLine)
          .single();
        expect(inHorizon.data?.id).toBe(inHorizonLine);

        const { error: lateInsertError } = await db.admin
          .from('budget_line')
          .insert({
            id: crypto.randomUUID(),
            budget_id: seed.budgetIdByMonth.get(7)!,
            name: 'Épargne tardive',
            amount: 'enc',
            kind: 'saving',
            recurrence: 'fixed',
            savings_goal_id: seed.goalId,
          });
        expect(lateInsertError?.message ?? '').toContain(
          'Savings goal line outside target horizon',
        );

        const { error: historicalUpdateError } = await db.admin
          .from('budget_line')
          .update({
            amount: 'enc-updated',
            savings_goal_id: seed.goalId,
          })
          .eq('id', existingLateLine);
        expect(historicalUpdateError).toBeNull();
      });

      it.each([
        ['foreign id', {}, 'Savings goal line not linked'],
        [
          'line became checked',
          { checkedAt: '2099-07-01T00:00:00Z' },
          'Savings goal release conflict',
        ],
      ] as const)(
        'rolls back on %s between preview and confirmation',
        async (_label, options, message) => {
          const seed = await seedGoalWithBudgets([7]);
          const lineId =
            'checkedAt' in options
              ? await seedLinkedLine(seed, 7, options)
              : crypto.randomUUID();

          const { error } = await seed.user.client.rpc(
            'release_savings_goal_lines',
            {
              p_goal_id: seed.goalId,
              p_mode: 'freeze',
              p_budget_line_ids: [lineId],
              p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
              p_expected_target_date: expectedTargetDate,
              p_goal_patch: { target_date: targetDate },
            },
          );

          expect(error?.message ?? '').toContain(message);
          const goal = await db.admin
            .from('savings_goal')
            .select('target_date')
            .eq('id', seed.goalId)
            .single();
          expect(goal.data?.target_date).toBe('2099-12-01');
          if ('checkedAt' in options) {
            const line = await db.admin
              .from('budget_line')
              .select('savings_goal_id, is_manually_adjusted')
              .eq('id', lineId)
              .single();
            expect(line.data).toMatchObject({
              savings_goal_id: seed.goalId,
              is_manually_adjusted: false,
            });
          }
        },
      );

      it('rolls back candidate changes when the goal patch is invalid', async () => {
        const seed = await seedGoalWithBudgets([7]);
        const candidate = await seedLinkedLine(seed, 7);

        const { error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [candidate],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: expectedTargetDate,
            p_goal_patch: {
              target_date: targetDate,
              status: 'INVALID',
            },
          },
        );

        expect(error).not.toBeNull();
        const line = await db.admin
          .from('budget_line')
          .select('savings_goal_id, is_manually_adjusted')
          .eq('id', candidate)
          .single();
        expect(line.data).toMatchObject({
          savings_goal_id: seed.goalId,
          is_manually_adjusted: false,
        });
        const goal = await db.admin
          .from('savings_goal')
          .select('target_date')
          .eq('id', seed.goalId)
          .single();
        expect(goal.data?.target_date).toBe('2099-12-01');
      });

      it('rejects a stale expected deadline before changing the goal or its lines', async () => {
        const seed = await seedGoalWithBudgets([7]);
        const candidate = await seedLinkedLine(seed, 7);

        const { error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'remove',
            p_budget_line_ids: [candidate],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: '2099-11-01',
            p_goal_patch: { target_date: targetDate },
          } as never,
        );

        expect(error?.message ?? '').toContain('Savings goal release conflict');
        const line = await db.admin
          .from('budget_line')
          .select('savings_goal_id')
          .eq('id', candidate)
          .single();
        expect(line.data?.savings_goal_id).toBe(seed.goalId);
        const goal = await db.admin
          .from('savings_goal')
          .select('target_date')
          .eq('id', seed.goalId)
          .single();
        expect(goal.data?.target_date).toBe('2099-12-01');
      });

      it.each([
        ['a field the user cannot edit', { balance_revision: 1 }],
        ['a start after the target date', { start_date: '2099-11-01' }],
      ])('refuses a patch with %s', async (_case, patch) => {
        const seed = await seedGoalWithBudgets([7]);

        const { error } = await seed.user.client.rpc(
          'release_savings_goal_lines',
          {
            p_goal_id: seed.goalId,
            p_mode: 'freeze',
            p_budget_line_ids: [],
            p_min_period_index: AFTER_TARGET_PERIOD_INDEX,
            p_expected_target_date: '2099-12-01',
            p_goal_patch: { target_date: targetDate, ...patch },
          },
        );

        expect(error?.message).toContain('Savings goal release patch invalid');
      });
    });
  },
);

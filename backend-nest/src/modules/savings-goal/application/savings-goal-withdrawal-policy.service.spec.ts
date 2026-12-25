import { describe, it, expect, mock } from 'bun:test';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SavingsGoalWithdrawalPolicyService } from './savings-goal-withdrawal-policy.service';
import type { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalLedger } from '../domain/savings-goal.entity';
import { savingsGoalLedger } from '@/test/fixtures/savings-goal-ledger.fixture';
import { createMockAuthenticatedUser } from '@/test/test-mocks';

const GOAL_ID = 'goal-1';
const REVISION = 7;

const mockUser = createMockAuthenticatedUser();

/**
 * Pot de 10'000 sans aucune prévision liée : `confirmed = initialAmount − Σ
 * retraits`, donc chaque test pilote le solde par ses seuls retraits.
 */
const ledgerAfter = (withdrawn = 0, initialAmount = 10_000) =>
  savingsGoalLedger({
    goal: { id: GOAL_ID, initialAmount },
    balanceRevision: REVISION,
    withdrawals: withdrawn ? [withdrawalOf(withdrawn)] : [],
  });

const withdrawalOf = (
  amount: number,
): SavingsGoalLedger['withdrawals'][number] => ({
  transactionId: 'withdrawal-1',
  budgetId: 'budget-1',
  name: 'Apport travaux',
  transactionDate: '2026-01-15T10:00:00Z',
  amount,
  month: 1,
  year: 2026,
});

function conflict(): BusinessException {
  return new BusinessException(
    ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_CONFLICT,
    undefined,
    { operation: 'test' },
  );
}

function build() {
  const mockRepo = { findLedger: mock().mockResolvedValue(ledgerAfter()) };
  const service = new SavingsGoalWithdrawalPolicyService(
    mockRepo as unknown as SupabaseSavingsGoalRepository,
  );
  return { mockRepo, service };
}

describe('SavingsGoalWithdrawalPolicyService', () => {
  it('hands the balance revision it read to the write', async () => {
    const { service } = build();

    const write = mock().mockResolvedValue('written');

    const result = await service.runAgainstBalance({
      goalId: GOAL_ID,
      debit: 4_500,
      user: mockUser,
      write,
    });

    expect(result).toBe('written');
    expect(write).toHaveBeenCalledWith(REVISION);
  });

  it('refuses a missing or foreign goal without writing', async () => {
    const { mockRepo, service } = build();

    const notFound = new BusinessException(
      ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND,
      { id: GOAL_ID },
    );
    mockRepo.findLedger.mockRejectedValueOnce(notFound);
    const write = mock();

    await expect(
      service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 1,
        user: mockUser,
        write,
      }),
    ).rejects.toBe(notFound);
    expect(write).not.toHaveBeenCalled();
  });

  describe('balance rule', () => {
    it('allows a withdrawal equal to the whole balance', async () => {
      const { service } = build();

      const write = mock().mockResolvedValue(undefined);

      await service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 10_000,
        user: mockUser,
        write,
      });

      expect(write).toHaveBeenCalledTimes(1);
    });

    it('accepts the exact cent balance despite JavaScript sum noise', async () => {
      const { mockRepo, service } = build();
      mockRepo.findLedger.mockResolvedValueOnce(ledgerAfter(0, 0.1 + 0.2));
      const write = mock().mockResolvedValue(undefined);

      await service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 0.3,
        user: mockUser,
        write,
      });

      expect(write).toHaveBeenCalledWith(REVISION);
    });

    it('refuses an overshoot of one cent without writing', async () => {
      const { service } = build();

      const write = mock();

      await expect(
        service.runAgainstBalance({
          goalId: GOAL_ID,
          debit: 10_000.01,
          user: mockUser,
          write,
        }),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE
          .code,
      });
      expect(write).not.toHaveBeenCalled();
    });

    it('never carries a figure into the error message', async () => {
      const { service } = build();

      const caught = await service
        .runAgainstBalance({
          goalId: GOAL_ID,
          debit: 99_999,
          user: mockUser,
          write: mock(),
        })
        .catch((error: unknown) => error);

      expect((caught as BusinessException).message).not.toMatch(/\d/);
    });

    it('counts existing withdrawals against the balance', async () => {
      const { mockRepo, service } = build();
      mockRepo.findLedger.mockResolvedValue(ledgerAfter(4_500));
      const write = mock();

      await expect(
        service.runAgainstBalance({
          goalId: GOAL_ID,
          debit: 5_500.01,
          user: mockUser,
          write,
        }),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE
          .code,
      });
      expect(write).not.toHaveBeenCalled();
    });

    it('lets a write through when nothing is drawn, even under a negative stock', async () => {
      const { mockRepo, service } = build();

      // Dépointer une prévision déjà retirée creuse le stock sous zéro — état
      // légitime, non clampé côté calcul. Supprimer le retrait est le geste qui
      // le répare : le refuser laisse la transaction en cul-de-sac.
      mockRepo.findLedger.mockResolvedValue(ledgerAfter(12_000));
      const write = mock().mockResolvedValue(undefined);

      await service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 0,
        user: mockUser,
        write,
      });

      expect(write).toHaveBeenCalledWith(REVISION);
    });

    it('gives an edited withdrawal its own amount back before arbitrating', async () => {
      const { mockRepo, service } = build();
      mockRepo.findLedger.mockResolvedValue(ledgerAfter(10_000));
      const write = mock().mockResolvedValue(undefined);

      await service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 9_000,
        creditBack: 10_000,
        user: mockUser,
        write,
      });

      expect(write).toHaveBeenCalledTimes(1);
    });
  });

  describe('conflict handling', () => {
    it('re-reads and retries once when the revision went stale', async () => {
      const { mockRepo, service } = build();

      const write = mock()
        .mockRejectedValueOnce(conflict())
        .mockResolvedValueOnce('written');
      mockRepo.findLedger
        .mockResolvedValueOnce(ledgerAfter())
        .mockResolvedValueOnce({ ...ledgerAfter(), balanceRevision: 8 });

      const result = await service.runAgainstBalance({
        goalId: GOAL_ID,
        debit: 100,
        user: mockUser,
        write,
      });

      expect(result).toBe('written');
      expect(write.mock.calls).toEqual([[REVISION], [8]]);
    });

    it('surfaces the conflict when the second attempt fails too', async () => {
      const { service } = build();

      const write = mock().mockRejectedValue(conflict());

      await expect(
        service.runAgainstBalance({
          goalId: GOAL_ID,
          debit: 100,
          user: mockUser,
          write,
        }),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_CONFLICT.code,
      });
      expect(write).toHaveBeenCalledTimes(2);
    });

    it('reports an insufficient balance when the retry finds the pot drained', async () => {
      const { mockRepo, service } = build();

      const write = mock().mockRejectedValueOnce(conflict());
      mockRepo.findLedger
        .mockResolvedValueOnce(ledgerAfter())
        .mockResolvedValueOnce(ledgerAfter(10_000));

      await expect(
        service.runAgainstBalance({
          goalId: GOAL_ID,
          debit: 6_000,
          user: mockUser,
          write,
        }),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE
          .code,
      });
      expect(write).toHaveBeenCalledTimes(1);
    });

    it('does not retry an error that is not a balance conflict', async () => {
      const { service } = build();

      const failure = new Error('constraint violation');
      const write = mock().mockRejectedValue(failure);

      await expect(
        service.runAgainstBalance({
          goalId: GOAL_ID,
          debit: 100,
          user: mockUser,
          write,
        }),
      ).rejects.toThrow(failure);
      expect(write).toHaveBeenCalledTimes(1);
    });
  });
});

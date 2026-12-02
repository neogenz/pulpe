import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import type {
  BudgetDataForRecalc,
  BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';

const BUDGET_ID = 'budget-current';
const USER_ID = 'user-abc';

/**
 * Persisted `monthly_budget.ending_balance` is the CURRENT-MONTH DELTA only —
 * `income − expenses` for the month. Rollover from prior months is added at
 * READ time by `find-all-budgets.use-case.ts:117/131`. Storing rollover into
 * the column would compound across months on every read path that adds
 * rollover, double-counting the carry-over.
 *
 * Cross-stack contract:
 *   - frontend `excel-export.service.ts:103` displays `endingBalance` as the
 *     month's "Solde final" delta;
 *   - iOS `BudgetListView+YearComponents.swift:13` documents the contract
 *     verbatim: "Sum of endingBalance per month (remaining - rollover) to
 *     avoid double-counting rollover across months".
 */

const MOCK_BUDGET_DATA: BudgetDataForRecalc = {
  budgetLines: [
    { id: 'bl-income', kind: 'income', amount: 500 },
    { id: 'bl-expense', kind: 'expense', amount: 100 },
  ],
  transactions: [],
};

describe('RecalculateBudgetBalancesUseCase', () => {
  let useCase: RecalculateBudgetBalancesUseCase;
  let mockRepo: {
    fetchBudgetDataForRecalc: ReturnType<typeof mock>;
    fetchBudgetUserId: ReturnType<typeof mock>;
    fetchAllBudgetsForRollover: ReturnType<typeof mock>;
    persistEndingBalance: ReturnType<typeof mock>;
  };
  let mockLogger: {
    info: ReturnType<typeof mock>;
    debug: ReturnType<typeof mock>;
    warn: ReturnType<typeof mock>;
    trace: ReturnType<typeof mock>;
  };

  beforeEach(() => {
    // A non-zero rollover so any regression that adds it to the persist path
    // shifts the asserted value visibly (400 → 1200), instead of 0 hiding the bug.
    mockRepo = {
      fetchBudgetDataForRecalc: mock(() => Promise.resolve(MOCK_BUDGET_DATA)),
      fetchBudgetUserId: mock(() => Promise.resolve(USER_ID)),
      fetchAllBudgetsForRollover: mock(() =>
        Promise.resolve([
          {
            id: 'budget-prior',
            month: 4,
            year: 2026,
            endingBalance: 800,
          },
          {
            id: BUDGET_ID,
            month: 5,
            year: 2026,
            endingBalance: null,
          },
        ]),
      ),
      persistEndingBalance: mock(() => Promise.resolve()),
    };

    mockLogger = {
      info: mock(() => {}),
      debug: mock(() => {}),
      warn: mock(() => {}),
      trace: mock(() => {}),
    };

    useCase = new RecalculateBudgetBalancesUseCase(
      mockRepo as unknown as BudgetRepositoryPort,
      mockLogger as never,
    );
  });

  describe('recalculate', () => {
    it('should persist current-month delta only (income − expenses), no rollover added', async () => {
      // Arrange
      // income=500, expenses=100 → expected delta = 400
      // Rollover MUST NOT be added at persist — it is applied at read time only.

      // Act
      await useCase.recalculate(BUDGET_ID);

      // Assert
      expect(mockRepo.persistEndingBalance).toHaveBeenCalledTimes(1);
      const persistedBalance = mockRepo.persistEndingBalance.mock
        .calls[0][1] as number;
      expect(persistedBalance).toBe(400);
    });

    it('should never call fetchAllBudgetsForRollover when persisting (rollover lives at read time)', async () => {
      // Act
      await useCase.recalculate(BUDGET_ID);

      // Assert: persist path must not touch rollover at all.
      expect(mockRepo.fetchAllBudgetsForRollover).not.toHaveBeenCalled();
    });

    it('should skip persisting (not throw) when an amount cannot be decrypted', async () => {
      // Arrange: one undecryptable ciphertext (e.g. legacy cross-DEK row).
      // The caller's mutation already committed, so recalc must NOT persist a
      // wrong balance AND must NOT brick the write — it skips and logs.
      mockRepo.fetchBudgetDataForRecalc = mock(() =>
        Promise.reject(
          new BusinessException(ERROR_DEFINITIONS.ENCRYPTION_DECRYPT_FAILED, {
            budgetId: BUDGET_ID,
          }),
        ),
      );
      useCase = new RecalculateBudgetBalancesUseCase(
        mockRepo as unknown as BudgetRepositoryPort,
        mockLogger as never,
      );

      // Act
      await useCase.recalculate(BUDGET_ID);

      // Assert: last correct balance preserved, poisoned row surfaced via warn.
      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('should still propagate a non-decrypt recalculation error', async () => {
      // Arrange: an infra failure (not a decrypt failure) must not be swallowed.
      const dbError = new Error('connection reset');
      mockRepo.fetchBudgetDataForRecalc = mock(() => Promise.reject(dbError));
      useCase = new RecalculateBudgetBalancesUseCase(
        mockRepo as unknown as BudgetRepositoryPort,
        mockLogger as never,
      );

      // Act + Assert
      await expect(useCase.recalculate(BUDGET_ID)).rejects.toThrow(
        'connection reset',
      );
      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
    });
  });

  describe('computeEndingBalances', () => {
    const sideAccounts = [
      {
        id: 'chantier',
        name: 'Chantier Dupont',
        direction: 'own' as const,
        archivedAt: null,
        separatedFromBudget: true,
        currency: 'CHF' as const,
      },
    ];

    it('should compute with the given accounts and write nothing', async () => {
      const results = await useCase.computeEndingBalances(['a'], sideAccounts);

      expect(results).toEqual([{ budgetId: 'a', endingBalance: 400 }]);
      expect(mockRepo.fetchBudgetDataForRecalc).toHaveBeenCalledWith(
        'a',
        sideAccounts,
      );
      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
    });

    it('should leave out a budget holding an undecryptable amount', async () => {
      mockRepo.fetchBudgetDataForRecalc = mock((budgetId: string) =>
        budgetId === 'bad'
          ? Promise.reject(
              new BusinessException(
                ERROR_DEFINITIONS.ENCRYPTION_DECRYPT_FAILED,
                {
                  budgetId,
                },
              ),
            )
          : Promise.resolve(MOCK_BUDGET_DATA),
      );

      const results = await useCase.computeEndingBalances(
        ['bad', 'good'],
        sideAccounts,
      );

      expect(results).toEqual([{ budgetId: 'good', endingBalance: 400 }]);
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('should propagate any other error', async () => {
      mockRepo.fetchBudgetDataForRecalc = mock(() =>
        Promise.reject(new Error('connection reset')),
      );

      await expect(
        useCase.computeEndingBalances(['a'], sideAccounts),
      ).rejects.toThrow('connection reset');
    });
  });

  describe('previewAvailable', () => {
    // The ticket's data set: October ends on 6 000 (Acompte Dupont 10 000,
    // Bois 4 000, both on Chantier Dupont), November holds Salaire 6 000 and
    // Carreleur 1 000 on Chantier Dupont.
    const CHANTIER = {
      id: 'chantier',
      name: 'Chantier Dupont',
      direction: 'own' as const,
      archivedAt: null,
      separatedFromBudget: true,
      currency: 'CHF' as const,
    };
    const stored = (october: number | null) => [
      { id: 'oct', month: 10, year: 2026, endingBalance: october },
      { id: 'nov', month: 11, year: 2026, endingBalance: null },
    ];
    const input = {
      userId: USER_ID,
      month: 11,
      year: 2026,
      payDayOfMonth: 1,
      budgetIds: ['oct', 'nov'],
      sideAccounts: [CHANTIER],
    };
    // Without `sideAccounts` every movement counts; with Chantier separated
    // only the salary is left in November and nothing in October.
    const budgetData = (budgetId: string, separated: boolean) => {
      const lines =
        budgetId === 'oct'
          ? [
              { id: 'a', kind: 'income', amount: 10000 },
              { id: 'b', kind: 'expense', amount: 4000 },
            ]
          : [
              { id: 's', kind: 'income', amount: 6000 },
              { id: 'c', kind: 'expense', amount: 1000 },
            ];
      return {
        budgetLines: separated ? lines.filter((l) => l.id === 's') : lines,
        transactions: [],
      } as BudgetDataForRecalc;
    };

    beforeEach(() => {
      mockRepo.fetchAllBudgetsForRollover = mock(() =>
        Promise.resolve(stored(6000)),
      );
      mockRepo.fetchBudgetDataForRecalc = mock(
        (budgetId: string, sideAccounts?: unknown[]) =>
          Promise.resolve(budgetData(budgetId, sideAccounts !== undefined)),
      );
    });

    it('should announce 11 000 then 6 000 when the account leaves the budget (CA1)', async () => {
      const result = await useCase.previewAvailable(input);

      expect(result).toEqual({ before: 11000, after: 6000 });
    });

    it('should announce 6 000 then 11 000 when the account returns (CA4, CA10)', async () => {
      mockRepo.fetchAllBudgetsForRollover = mock(() =>
        Promise.resolve(stored(0)),
      );
      mockRepo.fetchBudgetDataForRecalc = mock(
        (budgetId: string, sideAccounts?: unknown[]) =>
          Promise.resolve(budgetData(budgetId, sideAccounts === undefined)),
      );

      const result = await useCase.previewAvailable({
        ...input,
        sideAccounts: [{ ...CHANTIER, separatedFromBudget: false }],
      });

      expect(result).toEqual({ before: 6000, after: 11000 });
    });

    it('should follow an earlier month even when the current month is not touched', async () => {
      const result = await useCase.previewAvailable({
        ...input,
        budgetIds: ['oct'],
      });

      expect(result).toEqual({ before: 11000, after: 6000 });
    });

    it('should keep the stored result of a month holding an undecryptable amount', async () => {
      const base = mockRepo.fetchBudgetDataForRecalc;
      mockRepo.fetchBudgetDataForRecalc = mock(
        (budgetId: string, sideAccounts?: unknown[]) =>
          budgetId === 'oct'
            ? Promise.reject(
                new BusinessException(
                  ERROR_DEFINITIONS.ENCRYPTION_DECRYPT_FAILED,
                  { budgetId },
                ),
              )
            : base(budgetId, sideAccounts),
      );

      const result = await useCase.previewAvailable(input);

      // October keeps its stored 6 000; November (6 000) is recomputed.
      expect(result).toEqual({ before: 11000, after: 12000 });
    });

    it('should write nothing', async () => {
      await useCase.previewAvailable(input);

      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
    });

    it('should be null without a budget for the month', async () => {
      const result = await useCase.previewAvailable({ ...input, month: 12 });

      expect(result).toBeNull();
      expect(mockRepo.fetchBudgetDataForRecalc).not.toHaveBeenCalled();
    });
  });
});

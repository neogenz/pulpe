import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { MonthMovements } from '../domain/budget.entity';

const BUDGET_ID = 'budget-current';

/**
 * Persisted `monthly_budget.ending_balance` is the CURRENT-MONTH DELTA only:
 * `income − expenses`. Rollover from prior months is added at READ time, so
 * storing it in the column would double-count the carry-over on every read.
 * The web Excel export prints the column as is.
 */

const MONTH: MonthMovements = {
  budgetLines: [
    { id: 'bl-income', kind: 'income', amount: 500, checkedAt: null },
    { id: 'bl-expense', kind: 'expense', amount: 100, checkedAt: null },
  ],
  transactions: [],
  hasUnreadableAmount: false,
};

/** What the repository answers for the asked months. */
const movementsOf =
  (month: (budgetId: string, sideAccounts?: unknown[]) => MonthMovements) =>
  async ({ ids }: { ids: string[] }, sideAccounts?: unknown[]) =>
    new Map(ids.map((id) => [id, month(id, sideAccounts)]));

describe('RecalculateBudgetBalancesUseCase', () => {
  let useCase: RecalculateBudgetBalancesUseCase;
  let mockRepo: {
    fetchMonthMovements: ReturnType<typeof mock>;
    fetchBudgets: ReturnType<typeof mock>;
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
      fetchMonthMovements: mock(movementsOf(() => MONTH)),
      fetchBudgets: mock(() =>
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
      mockRepo as unknown as SupabaseBudgetRepository,
      mockLogger as never,
    );
  });

  describe('recalculate', () => {
    it('should persist current-month delta only (income − expenses), no rollover added', async () => {
      // Arrange
      // income=500, expenses=100 → expected delta = 400
      // Rollover MUST NOT be added at persist — it is applied at read time only.

      // Act
      await useCase.recalculate([BUDGET_ID]);

      // Assert
      expect(mockRepo.persistEndingBalance).toHaveBeenCalledTimes(1);
      const persistedBalance = mockRepo.persistEndingBalance.mock
        .calls[0][1] as number;
      expect(persistedBalance).toBe(400);
    });

    it('should never read the other months when persisting (rollover lives at read time)', async () => {
      // Act
      await useCase.recalculate([BUDGET_ID]);

      // Assert: persist path must not touch rollover at all.
      expect(mockRepo.fetchBudgets).not.toHaveBeenCalled();
    });

    it('should read every month at once and answer what it stored', async () => {
      const results = await useCase.recalculate(['a', 'b']);

      expect(results).toEqual([
        { budgetId: 'a', endingBalance: 400 },
        { budgetId: 'b', endingBalance: 400 },
      ]);
      expect(mockRepo.persistEndingBalance.mock.calls).toEqual([
        ['a', 400],
        ['b', 400],
      ]);
      expect(mockRepo.fetchMonthMovements).toHaveBeenCalledTimes(1);
    });

    it('should wait for every write before failing, so a rollback never races one', async () => {
      let isSecondWritten = false;
      mockRepo.persistEndingBalance = mock(async (budgetId: string) => {
        if (budgetId === 'a') throw new Error('write failed');
        await new Promise((resolve) => setTimeout(resolve, 5));
        isSecondWritten = true;
      });

      await expect(useCase.recalculate(['a', 'b'])).rejects.toThrow(
        'write failed',
      );
      expect(isSecondWritten).toBe(true);
    });

    it('should write and log nothing without a month', async () => {
      expect(await useCase.recalculate([])).toEqual([]);

      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
      expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('should skip persisting (not throw) when an amount cannot be decrypted', async () => {
      // Arrange: one undecryptable ciphertext (e.g. legacy cross-DEK row).
      // The caller's mutation already committed, so recalc must NOT persist a
      // wrong balance AND must NOT brick the write — it skips and logs.
      mockRepo.fetchMonthMovements = mock(
        movementsOf(() => ({ ...MONTH, hasUnreadableAmount: true })),
      );

      // Act
      await useCase.recalculate([BUDGET_ID]);

      // Assert: last correct balance preserved, poisoned row surfaced via warn.
      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('should still propagate a non-decrypt recalculation error', async () => {
      // Arrange: an infra failure (not a decrypt failure) must not be swallowed.
      const dbError = new Error('connection reset');
      mockRepo.fetchMonthMovements = mock(() => Promise.reject(dbError));

      // Act + Assert
      await expect(useCase.recalculate([BUDGET_ID])).rejects.toThrow(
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
      expect(mockRepo.fetchMonthMovements).toHaveBeenCalledWith(
        { ids: ['a'] },
        sideAccounts,
      );
      expect(mockRepo.persistEndingBalance).not.toHaveBeenCalled();
    });

    it('should leave out a budget holding an undecryptable amount', async () => {
      mockRepo.fetchMonthMovements = mock(
        movementsOf((budgetId) => ({
          ...MONTH,
          hasUnreadableAmount: budgetId === 'bad',
        })),
      );

      const results = await useCase.computeEndingBalances(
        ['bad', 'good'],
        sideAccounts,
      );

      expect(results).toEqual([{ budgetId: 'good', endingBalance: 400 }]);
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('should propagate any other error', async () => {
      mockRepo.fetchMonthMovements = mock(() =>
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
      month: 11,
      year: 2026,
      budgetIds: ['oct', 'nov'],
      sideAccounts: [CHANTIER],
    };
    // Without `sideAccounts` every movement counts; with Chantier separated
    // only the salary is left in November and nothing in October.
    const budgetData = (
      budgetId: string,
      separated: boolean,
    ): MonthMovements => {
      const line = (
        id: string,
        kind: 'income' | 'expense',
        amount: number,
      ) => ({ id, kind, amount, checkedAt: null });
      const lines =
        budgetId === 'oct'
          ? [line('a', 'income', 10000), line('b', 'expense', 4000)]
          : [line('s', 'income', 6000), line('c', 'expense', 1000)];
      return {
        budgetLines: separated ? lines.filter((l) => l.id === 's') : lines,
        transactions: [],
        hasUnreadableAmount: false,
      };
    };

    beforeEach(() => {
      mockRepo.fetchBudgets = mock(() => Promise.resolve(stored(6000)));
      mockRepo.fetchMonthMovements = mock(
        movementsOf((budgetId, sideAccounts) =>
          budgetData(budgetId, sideAccounts !== undefined),
        ),
      );
    });

    it('should announce 11 000 then 6 000 when the account leaves the budget (CA1)', async () => {
      const result = await useCase.previewAvailable(input);

      expect(result).toEqual({ before: 11000, after: 6000 });
    });

    it('should announce 6 000 then 11 000 when the account returns (CA4, CA10)', async () => {
      mockRepo.fetchBudgets = mock(() => Promise.resolve(stored(0)));
      mockRepo.fetchMonthMovements = mock(
        movementsOf((budgetId, sideAccounts) =>
          budgetData(budgetId, sideAccounts === undefined),
        ),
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
      mockRepo.fetchMonthMovements = mock(
        movementsOf((budgetId, sideAccounts) => ({
          ...budgetData(budgetId, sideAccounts !== undefined),
          hasUnreadableAmount: budgetId === 'oct',
        })),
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
      expect(mockRepo.fetchMonthMovements).not.toHaveBeenCalled();
    });
  });
});

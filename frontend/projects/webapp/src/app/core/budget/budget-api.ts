import { inject, Service } from '@angular/core';
import {
  type Budget,
  type BudgetCreate,
  budgetCreateSchema,
  type BudgetDeleteResponse,
  budgetDeleteResponseSchema,
  type BudgetDeletionImpact,
  budgetDeletionImpactResponseSchema,
  type EarlierSeparatedMonth,
  earlierSeparatedMovementsResponseSchema,
  budgetDetailsResponseSchema,
  budgetExistsResponseSchema,
  type BudgetExportResponse,
  budgetExportResponseSchema,
  type BudgetGenerate,
  type BudgetGenerateResponse,
  budgetGenerateSchema,
  budgetGenerateResponseSchema,
  budgetListResponseSchema,
  budgetResponseSchema,
  budgetSparseListResponseSchema,
  type BudgetLine,
  type SeparatedAccountMovements,
  type BudgetLineCreate,
  budgetLineCreateSchema,
  type BudgetLineUpdate,
  budgetLineUpdateSchema,
  type BudgetLineResponse,
  budgetLineResponseSchema,
  type BudgetLineDeleteResponse,
  budgetLineDeleteResponseSchema,
  type BudgetLineSavingsWithdrawalCreate,
  budgetLineSavingsWithdrawalCreateSchema,
  type BudgetLineSavingsWithdrawalResponse,
  budgetLineSavingsWithdrawalResponseSchema,
  type BudgetLineSavingsWithdrawalDeleteQuery,
  type BudgetLinePostponeResponse,
  budgetLinePostponeResponseSchema,
  type BudgetLineSpreadCreate,
  budgetLineSpreadCreateSchema,
  type BudgetLineSpreadResponse,
  budgetLineSpreadResponseSchema,
  type BudgetLineSpreadFromLineCreate,
  budgetLineSpreadFromLineCreateSchema,
  type TransactionSpreadFromTxnCreate,
  transactionSpreadFromTxnCreateSchema,
  type SpreadFromExistingPeriod,
  type SpreadOccurrence,
  spreadOccurrencesResponseSchema,
  type Transaction,
  type TransactionListResponse,
  transactionListResponseSchema,
} from 'pulpe-shared';
import { type Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { ApiClient } from '../api/api-client';

/** `budgetLines` and `transactions` are the budget side; the rest sits in `separatedAccounts`. */
export type BudgetDetailsViewModel = {
  transactions: Transaction[];
  budgetLines: BudgetLine[];
  separatedAccounts: SeparatedAccountMovements[];
  /** Day each monthly forecast is usually checked, by line id; absent on older servers. */
  checkingDays?: Record<string, number>;
} & Budget;

@Service()
export class BudgetApi {
  readonly #api = inject(ApiClient);

  createBudget$(templateData: BudgetCreate): Observable<Budget> {
    return this.#api
      .post$('/budgets', templateData, budgetResponseSchema, budgetCreateSchema)
      .pipe(map((response) => response.data));
  }

  generateBudgets$(data: BudgetGenerate): Observable<BudgetGenerateResponse> {
    return this.#api.post$(
      '/budgets/generate',
      data,
      budgetGenerateResponseSchema,
      budgetGenerateSchema,
    );
  }

  getAllBudgets$(): Observable<Budget[]> {
    return this.#api.get$('/budgets', budgetListResponseSchema).pipe(
      map((response) => response.data),
      map((budgets) =>
        budgets.toSorted((a, b) => {
          if (a.year !== b.year) return a.year - b.year;
          return a.month - b.month;
        }),
      ),
    );
  }

  checkBudgetExists$(): Observable<boolean> {
    return this.#api
      .get$('/budgets/exists', budgetExistsResponseSchema)
      .pipe(map((response) => response.hasBudget));
  }

  getBudgetWithDetails$(budgetId: string): Observable<BudgetDetailsViewModel> {
    return this.#api
      .get$(`/budgets/${budgetId}/details`, budgetDetailsResponseSchema)
      .pipe(
        map(({ data }) => ({
          ...data.budget,
          budgetLines: data.budgetLines,
          transactions: data.transactions,
          separatedAccounts: data.separatedAccounts,
          checkingDays: data.checkingDays,
        })),
      );
  }

  /** What is left to point on the separated accounts in the months before this one. */
  earlierSeparatedMovements$(
    budgetId: string,
  ): Observable<EarlierSeparatedMonth[]> {
    return this.#api
      .get$(
        `/budgets/${budgetId}/earlier-separated-movements`,
        earlierSeparatedMovementsResponseSchema,
      )
      .pipe(map((response) => response.data));
  }

  /** What deleting this month takes with it, links to other months included. */
  getDeletionImpact$(budgetId: string): Observable<BudgetDeletionImpact> {
    return this.#api
      .get$(
        `/budgets/${budgetId}/deletion-impact`,
        budgetDeletionImpactResponseSchema,
      )
      .pipe(map((response) => response.data));
  }

  /**
   * `confirmLinks` is the second half of the handshake: the server refuses a
   * linked month (409) until the caller says it read the impact.
   */
  deleteBudget$(
    budgetId: string,
    confirmLinks: boolean,
  ): Observable<BudgetDeleteResponse> {
    return this.#api.delete$(
      `/budgets/${budgetId}?confirmLinks=${confirmLinks}`,
      budgetDeleteResponseSchema,
    );
  }

  getBudgetForMonth$(month: string, year: string): Observable<Budget | null> {
    const monthNumber = parseInt(month, 10);
    const yearNumber = parseInt(year, 10);

    if (Number.isNaN(monthNumber) || Number.isNaN(yearNumber)) {
      return of(null);
    }

    return this.getAllBudgets$().pipe(
      map(
        (budgets) =>
          budgets.find(
            (budget) =>
              budget.month === monthNumber && budget.year === yearNumber,
          ) ?? null,
      ),
    );
  }

  getDashboardData$(
    month: string,
    year: string,
  ): Observable<{
    budget: Budget | null;
    transactions: Transaction[];
    budgetLines: BudgetLine[];
    separatedAccounts?: SeparatedAccountMovements[];
    checkingDays?: Record<string, number>;
  }> {
    return this.getBudgetForMonth$(month, year).pipe(
      switchMap((budget) => {
        if (!budget) {
          return of({
            budget: null,
            transactions: [] as Transaction[],
            budgetLines: [] as BudgetLine[],
          });
        }

        return this.getBudgetWithDetails$(budget.id).pipe(
          map((details) => ({ budget, ...details })),
        );
      }),
    );
  }

  getHistoryData$(): Observable<
    {
      id: string;
      month: number;
      year: number;
      income: number;
      expenses: number;
      savings: number;
    }[]
  > {
    return this.#api
      .get$(
        '/budgets?fields=month,year,totalIncome,totalExpenses,totalSavings&limit=24',
        budgetSparseListResponseSchema,
      )
      .pipe(
        map((response) =>
          response.data
            .filter(
              (b): b is typeof b & { month: number; year: number } =>
                b.month != null && b.year != null,
            )
            .map((b) => ({
              id: b.id,
              month: b.month,
              year: b.year,
              income: b.totalIncome ?? 0,
              expenses: b.totalExpenses ?? 0,
              savings: b.totalSavings ?? 0,
            })),
        ),
      );
  }

  exportAllBudgets$(): Observable<BudgetExportResponse> {
    return this.#api.get$('/budgets/export', budgetExportResponseSchema);
  }

  createBudgetLine$(data: BudgetLineCreate): Observable<BudgetLineResponse> {
    return this.#api.post$(
      '/budget-lines',
      data,
      budgetLineResponseSchema,
      budgetLineCreateSchema,
    );
  }

  createBudgetLineSpread$(
    data: BudgetLineSpreadCreate,
  ): Observable<BudgetLineSpreadResponse> {
    return this.#api.post$(
      '/budget-lines/spread',
      data,
      budgetLineSpreadResponseSchema,
      budgetLineSpreadCreateSchema,
    );
  }

  /**
   * SPREAD-EXISTING (PUL-17 v1.1) — total-preserving spread of an existing
   * prévision. The server reads the source amount `T`, redistributes it into
   * `T/N` per period, fans out, then DELETES the source. Same fan-out response
   * shape as the additive create (`budgetLineSpreadResponseSchema`).
   */
  spreadExistingBudgetLine$(
    id: string,
    periods: SpreadFromExistingPeriod[],
  ): Observable<BudgetLineSpreadResponse> {
    return this.#api.post$(
      `/budget-lines/${id}/spread`,
      { periods } satisfies BudgetLineSpreadFromLineCreate,
      budgetLineSpreadResponseSchema,
      budgetLineSpreadFromLineCreateSchema,
    );
  }

  /**
   * SPREAD-EXISTING (PUL-17 v1.1) — total-preserving spread of an existing free
   * transaction. The réel is DELETED and replaced by the smoothed plan (M0
   * drops to `T/N`). Same fan-out response shape as the prévision path.
   */
  spreadExistingTransaction$(
    id: string,
    periods: SpreadFromExistingPeriod[],
  ): Observable<BudgetLineSpreadResponse> {
    return this.#api.post$(
      `/transactions/${id}/spread`,
      { periods } satisfies TransactionSpreadFromTxnCreate,
      budgetLineSpreadResponseSchema,
      transactionSpreadFromTxnCreateSchema,
    );
  }

  getSpreadOccurrences$(spreadGroupId: string): Observable<SpreadOccurrence[]> {
    return this.#api
      .get$(
        `/budget-lines/spread/${spreadGroupId}`,
        spreadOccurrencesResponseSchema,
      )
      .pipe(map((response) => response.data));
  }

  updateBudgetLine$(
    id: string,
    data: BudgetLineUpdate,
  ): Observable<BudgetLineResponse> {
    return this.#api.patch$(
      `/budget-lines/${id}`,
      data,
      budgetLineResponseSchema,
      budgetLineUpdateSchema,
    );
  }

  deleteBudgetLine$(id: string): Observable<BudgetLineDeleteResponse> {
    return this.#api.delete$(
      `/budget-lines/${id}`,
      budgetLineDeleteResponseSchema,
    );
  }

  /**
   * SAVINGS WITHDRAWAL (PUL-292) — "piocher dans son épargne". One call creates
   * the linked couple: a Revenu on the viewed month M and an Épargne on M+1
   * ("Remettre sur ton épargne"). Single frozen FX quad + idempotency `groupId`
   * (mirrors the additive spread create).
   */
  createSavingsWithdrawal$(
    data: BudgetLineSavingsWithdrawalCreate,
  ): Observable<BudgetLineSavingsWithdrawalResponse> {
    return this.#api.post$(
      '/budget-lines/savings-withdrawal',
      data,
      budgetLineSavingsWithdrawalResponseSchema,
      budgetLineSavingsWithdrawalCreateSchema,
    );
  }

  /**
   * Grouped delete of a savings-withdrawal couple (PUL-292, CA9). `scope=pair`
   * removes both lines; `scope=repayment` removes only the M+1 Épargne — the
   * Revenu keeps its group id so its "pris sur ton épargne" badge stays true.
   */
  deleteSavingsWithdrawal$(
    groupId: string,
    scope: BudgetLineSavingsWithdrawalDeleteQuery['scope'],
  ): Observable<BudgetLineDeleteResponse> {
    return this.#api.delete$(
      `/budget-lines/savings-withdrawal/${groupId}?scope=${scope}`,
      budgetLineDeleteResponseSchema,
    );
  }

  resetBudgetLineFromTemplate$(id: string): Observable<BudgetLineResponse> {
    return this.#api.post$(
      `/budget-lines/${id}/reset-from-template`,
      {},
      budgetLineResponseSchema,
    );
  }

  postponeBudgetLine$(id: string): Observable<BudgetLinePostponeResponse> {
    return this.#api.post$(
      `/budget-lines/${id}/postpone`,
      {},
      budgetLinePostponeResponseSchema,
    );
  }

  toggleBudgetLineCheck$(budgetLineId: string): Observable<BudgetLineResponse> {
    return this.#api.post$(
      `/budget-lines/${budgetLineId}/toggle-check`,
      {},
      budgetLineResponseSchema,
    );
  }

  checkBudgetLineTransactions$(
    budgetLineId: string,
  ): Observable<TransactionListResponse> {
    return this.#api.post$(
      `/budget-lines/${budgetLineId}/check-transactions`,
      {},
      transactionListResponseSchema,
    );
  }
}

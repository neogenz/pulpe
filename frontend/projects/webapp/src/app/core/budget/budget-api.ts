import { inject, Service } from '@angular/core';
import {
  type Budget,
  type BudgetCreate,
  budgetCreateSchema,
  type BudgetDeletionImpact,
  budgetDeletionImpactResponseSchema,
  type EarlierSeparatedMonth,
  earlierSeparatedMovementsResponseSchema,
  budgetDetailsResponseSchema,
  budgetExistsResponseSchema,
  budgetExportResponseSchema,
  type BudgetGenerate,
  type BudgetPeriod,
  budgetGenerateSchema,
  budgetGenerateResponseSchema,
  budgetListResponseSchema,
  budgetSparseListResponseSchema,
  budgetResponseSchema,
  type BudgetLine,
  type SeparatedAccountMovements,
  type BudgetLineCreate,
  budgetLineCreateSchema,
  type BudgetLineUpdate,
  budgetLineUpdateSchema,
  budgetLineResponseSchema,
  type BudgetLineSavingsWithdrawalCreate,
  budgetLineSavingsWithdrawalCreateSchema,
  budgetLineSavingsWithdrawalResponseSchema,
  type BudgetLineSavingsWithdrawalDeleteQuery,
  budgetLinePostponeResponseSchema,
  type BudgetLineSpreadCreate,
  budgetLineSpreadCreateSchema,
  budgetLineSpreadResponseSchema,
  type BudgetLineSpreadFromLineCreate,
  budgetLineSpreadFromLineCreateSchema,
  type TransactionSpreadFromTxnCreate,
  transactionSpreadFromTxnCreateSchema,
  periodIndex,
  type SpreadOccurrence,
  spreadOccurrencesResponseSchema,
  type Transaction,
  transactionListResponseSchema,
  deleteResponseSchema,
} from 'pulpe-shared';
import { catchError, map, type Observable, of, switchMap } from 'rxjs';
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

  generateBudgets$(data: BudgetGenerate) {
    return this.#api.post$(
      '/budgets/generate',
      data,
      budgetGenerateResponseSchema,
      budgetGenerateSchema,
    );
  }

  getAllBudgets$(): Observable<Budget[]> {
    return this.#api.get$('/budgets', budgetListResponseSchema).pipe(
      // Until v0.67.0 is retired, only a sparse request can supply its totals.
      switchMap(({ data }) => {
        if (
          !data.length ||
          data.some((month) => month.totalIncome !== undefined)
        )
          return of(data);
        return this.#api
          .get$(
            '/budgets?fields=totalIncome,totalExpenses,totalSavings',
            budgetSparseListResponseSchema,
          )
          .pipe(
            map((response) => {
              const totals = new Map(
                response.data.map(
                  ({ id, totalIncome, totalExpenses, totalSavings }) => [
                    id,
                    { totalIncome, totalExpenses, totalSavings },
                  ],
                ),
              );
              return data.map((month) => ({
                ...month,
                ...totals.get(month.id),
              }));
            }),
            catchError(() => of(data)),
          );
      }),
      map((budgets) =>
        budgets.toSorted((a, b) => periodIndex(a) - periodIndex(b)),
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
  deleteBudget$(budgetId: string, confirmLinks: boolean) {
    return this.#api.delete$(
      `/budgets/${budgetId}?confirmLinks=${confirmLinks}`,
      deleteResponseSchema,
    );
  }

  exportAllBudgets$() {
    return this.#api.get$('/budgets/export', budgetExportResponseSchema);
  }

  createBudgetLine$(data: BudgetLineCreate) {
    return this.#api.post$(
      '/budget-lines',
      data,
      budgetLineResponseSchema,
      budgetLineCreateSchema,
    );
  }

  createBudgetLineSpread$(data: BudgetLineSpreadCreate) {
    return this.#api.post$(
      '/budget-lines/spread',
      data,
      budgetLineSpreadResponseSchema,
      budgetLineSpreadCreateSchema,
    );
  }

  /**
   * SPREAD-EXISTING — total-preserving spread of an existing
   * prévision. The server reads the source amount `T`, redistributes it into
   * `T/N` per period, fans out, then DELETES the source. Same fan-out response
   * shape as the additive create (`budgetLineSpreadResponseSchema`).
   */
  spreadExistingBudgetLine$(id: string, periods: BudgetPeriod[]) {
    return this.#api.post$(
      `/budget-lines/${id}/spread`,
      { periods } satisfies BudgetLineSpreadFromLineCreate,
      budgetLineSpreadResponseSchema,
      budgetLineSpreadFromLineCreateSchema,
    );
  }

  /**
   * SPREAD-EXISTING — total-preserving spread of an existing free
   * transaction. The réel is DELETED and replaced by the smoothed plan (M0
   * drops to `T/N`). Same fan-out response shape as the prévision path.
   */
  spreadExistingTransaction$(id: string, periods: BudgetPeriod[]) {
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

  updateBudgetLine$(id: string, data: BudgetLineUpdate) {
    return this.#api.patch$(
      `/budget-lines/${id}`,
      data,
      budgetLineResponseSchema,
      budgetLineUpdateSchema,
    );
  }

  deleteBudgetLine$(id: string) {
    return this.#api.delete$(`/budget-lines/${id}`, deleteResponseSchema);
  }

  /**
   * SAVINGS WITHDRAWAL — "piocher dans son épargne". One call creates
   * the linked couple: a Revenu on the viewed month M and an Épargne on M+1
   * ("Remettre sur ton épargne"). Single frozen FX quad + idempotency `groupId`
   * (mirrors the additive spread create).
   */
  createSavingsWithdrawal$(data: BudgetLineSavingsWithdrawalCreate) {
    return this.#api.post$(
      '/budget-lines/savings-withdrawal',
      data,
      budgetLineSavingsWithdrawalResponseSchema,
      budgetLineSavingsWithdrawalCreateSchema,
    );
  }

  /**
   * Grouped delete of a savings-withdrawal couple. `scope=pair`
   * removes both lines; `scope=repayment` removes only the M+1 Épargne — the
   * Revenu keeps its group id so its "pris sur ton épargne" badge stays true.
   */
  deleteSavingsWithdrawal$(
    groupId: string,
    scope: BudgetLineSavingsWithdrawalDeleteQuery['scope'],
  ) {
    return this.#api.delete$(
      `/budget-lines/savings-withdrawal/${groupId}?scope=${scope}`,
      deleteResponseSchema,
    );
  }

  resetBudgetLineFromTemplate$(id: string) {
    return this.#api.post$(
      `/budget-lines/${id}/reset-from-template`,
      {},
      budgetLineResponseSchema,
    );
  }

  postponeBudgetLine$(id: string) {
    return this.#api.post$(
      `/budget-lines/${id}/postpone`,
      {},
      budgetLinePostponeResponseSchema,
    );
  }

  toggleBudgetLineCheck$(budgetLineId: string) {
    return this.#api.post$(
      `/budget-lines/${budgetLineId}/toggle-check`,
      {},
      budgetLineResponseSchema,
    );
  }

  checkBudgetLineTransactions$(budgetLineId: string) {
    return this.#api.post$(
      `/budget-lines/${budgetLineId}/check-transactions`,
      {},
      transactionListResponseSchema,
    );
  }
}

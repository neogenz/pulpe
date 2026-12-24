import { effect, inject, Service, untracked } from '@angular/core';
import {
  type SavingsGoalCreate,
  savingsGoalCreateSchema,
  savingsGoalListResponseSchema,
  savingsGoalProgressResponseSchema,
  savingsGoalResponseSchema,
  type SavingsGoalDeletionCommand,
  savingsGoalDeletionCommandSchema,
  savingsGoalDeletionImpactResponseSchema,
  savingsGoalContributionsResponseSchema,
  type SavingsGoalUpdate,
  savingsGoalUpdateSchema,
  type SavingsGoalPlanApply,
  savingsGoalPlanApplySchema,
  savingsGoalPlanApplyResponseSchema,
  savingsGoalFutureLinesResponseSchema,
  type SavingsGoalGenerationStop,
  savingsGoalGenerationStopSchema,
  savingsGoalGenerationStopResponseSchema,
  savingsGoalWithdrawalOptionsResponseSchema,
  savingsGoalWithdrawalsResponseSchema,
  deleteResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { BudgetApi } from '@core/budget/budget-api';
import { DataCache } from 'ngx-ziflux';

@Service()
export class SavingsGoalApi {
  readonly #api = inject(ApiClient);
  readonly #budgetApi = inject(BudgetApi);
  readonly cache = new DataCache({
    name: 'savings-goals',
    staleTime: 30_000,
    expireTime: 300_000,
  });

  constructor() {
    // Goal progress is computed server-side from budget lines + transactions.
    // Any budget-domain mutation (transaction pointée, ligne modifiée…) must
    // mark progress stale, otherwise the goal detail serves the pre-mutation
    // confirmed amount for up to staleTime. Withdrawals (PUL-329) ride the same
    // signal: a linked income is a transaction, so creating, editing or
    // deleting one already bumps the budget cache version.
    effect(() => {
      if (this.#budgetApi.cache.version() === 0) return;
      untracked(() => {
        this.cache.invalidate(['savings-goals', 'progress']);
        this.cache.invalidate(['savings-goals', 'contributions']);
        this.cache.invalidate(['savings-goals', 'withdrawals']);
        this.cache.invalidate(['savings-goals', 'withdrawal-options']);
      });
    });
  }

  clearCache(): void {
    this.cache.clear();
  }

  getAll$() {
    return this.#api.get$('/savings-goals', savingsGoalListResponseSchema);
  }

  getProgress$(id: string) {
    return this.#api.get$(
      `/savings-goals/${id}/progress`,
      savingsGoalProgressResponseSchema,
    );
  }

  getContributions$(id: string) {
    return this.#api.get$(
      `/savings-goals/${id}/contributions`,
      savingsGoalContributionsResponseSchema,
    );
  }

  /**
   * Objectifs pouvant financer un revenu (PUL-329). Le serveur filtre les
   * soldes nuls et renvoie le disponible dans la devise du compte : le client
   * n'invente aucun calcul de sélection.
   */
  getWithdrawalOptions$() {
    return this.#api.get$(
      '/savings-goals/withdrawal-options',
      savingsGoalWithdrawalOptionsResponseSchema,
    );
  }

  /** Historique des retraits d'un objectif, du plus récent au plus ancien. */
  getWithdrawals$(id: string) {
    return this.#api.get$(
      `/savings-goals/${id}/withdrawals`,
      savingsGoalWithdrawalsResponseSchema,
    );
  }

  create$(goal: SavingsGoalCreate) {
    return this.#api.post$(
      '/savings-goals',
      goal,
      savingsGoalResponseSchema,
      savingsGoalCreateSchema,
    );
  }

  update$(id: string, updates: SavingsGoalUpdate) {
    return this.#api.patch$(
      `/savings-goals/${id}`,
      updates,
      savingsGoalResponseSchema,
      savingsGoalUpdateSchema,
    );
  }

  getDeletionImpact$(id: string) {
    return this.#api.get$(
      `/savings-goals/${id}/deletion-impact`,
      savingsGoalDeletionImpactResponseSchema,
    );
  }

  applyDeletion$(id: string, command: SavingsGoalDeletionCommand) {
    return this.#api.post$(
      `/savings-goals/${id}/deletion`,
      command,
      deleteResponseSchema,
      savingsGoalDeletionCommandSchema,
    );
  }

  /**
   * Applies a simulated plan (`POST /savings-goals/:id/plan`). Amount-only,
   * pessimistic write — the server recomputes the progression. Touches budget
   * lines across several months. Cache settlement belongs to the caller's
   * mutation because provisioning may commit before a later RPC failure.
   */
  applyPlan$(id: string, plan: SavingsGoalPlanApply) {
    return this.#api.post$(
      `/savings-goals/${id}/plan`,
      plan,
      savingsGoalPlanApplyResponseSchema,
      savingsGoalPlanApplySchema,
    );
  }

  /**
   * Candidates advisory à l'arrêt de génération (PUL-285 CA5) : prévisions
   * liées futures non pointées, non ajustées à la main. Le serveur calcule la
   * borne payDay-aware — le client ne filtre rien.
   */
  getFutureLines$(id: string, targetDate?: string) {
    const query = targetDate
      ? `?targetDate=${encodeURIComponent(targetDate)}`
      : '';
    return this.#api.get$(
      `/savings-goals/${id}/future-lines${query}`,
      savingsGoalFutureLinesResponseSchema,
    );
  }

  /**
   * Applique la décision advisory figer/retirer (PUL-285 CA8). Atomique
   * serveur-side — tout id inéligible refuse l'ensemble.
   */
  applyGenerationStop$(id: string, decision: SavingsGoalGenerationStop) {
    return this.#api.post$(
      `/savings-goals/${id}/generation-stop`,
      decision,
      savingsGoalGenerationStopResponseSchema,
      savingsGoalGenerationStopSchema,
    );
  }
}

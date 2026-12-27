import { inject, Service } from '@angular/core';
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

@Service()
export class SavingsGoalApi {
  readonly #api = inject(ApiClient);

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

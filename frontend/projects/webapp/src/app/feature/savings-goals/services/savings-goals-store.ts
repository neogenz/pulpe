import { Service, computed, inject, signal, type Signal } from '@angular/core';
import {
  API_ERROR_CODES,
  type SavingsGoal,
  type SavingsGoalContribution,
  type SavingsGoalCreate,
  type SavingsGoalDeletionCommand,
  type SavingsGoalDeletionImpact,
  type SavingsGoalFutureLine,
  type SavingsGoalGenerationStop,
  type SavingsGoalPlanApply,
  type SavingsGoalPlanApplyResponse,
  type SavingsGoalProgress,
  type SavingsGoalResponse,
  type SavingsGoalUpdate,
  type SavingsGoalWithdrawal,
  type SavingsGoalPlannedWithdrawal,
  type SavingsGoalPlanOnlyWithdrawal,
} from 'pulpe-shared';
import { firstValueFrom, map, type Observable } from 'rxjs';
import { cachedResource } from 'ngx-ziflux';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { MoneyCache } from '@core/cache/money-cache';
import {
  injectSavingsGoalListResource,
  injectSavingsGoalProgressResource,
} from '@core/savings-goal/savings-goal-resources';
import { isApiError } from '@core/api/api-error';

@Service({ autoProvided: false })
export class SavingsGoalStore {
  readonly #api = inject(SavingsGoalApi);
  readonly #cache = inject(MoneyCache);

  readonly savingsGoals = injectSavingsGoalListResource();

  readonly goals = computed<SavingsGoal[]>(
    () => this.savingsGoals.value() ?? [],
  );
  readonly isEmpty = computed(() => this.goals().length === 0);

  // ── Detail page (PUL-8) ──
  // One goal is "selected" when a detail page is mounted. The goal entity comes
  // from the already-loaded list (no extra request); progression comes from the
  // dedicated /progress endpoint (server computes every formula).
  readonly #selectedGoalId = signal<string | null>(null);

  readonly selectedGoal = computed<SavingsGoal | null>(() => {
    const id = this.#selectedGoalId();
    if (!id) return null;
    return this.goals().find((goal) => goal.id === id) ?? null;
  });

  readonly #progressResource = injectSavingsGoalProgressResource(
    this.#selectedGoalId,
  );

  readonly progress = computed<SavingsGoalProgress | null>(
    () => this.#progressResource.value() ?? null,
  );
  readonly isProgressLoading = this.#progressResource.isLoading;
  readonly progressError = this.#progressResource.error;

  // Linked saving lines + their allocated transactions (across all budgets).
  readonly #contributionsResource = this.#forGoal(
    'contributions',
    this.#selectedGoalId,
    (goalId) =>
      this.#api.getContributions$(goalId).pipe(map((res) => res.data)),
  );

  readonly contributions = computed<SavingsGoalContribution[]>(
    () => this.#contributionsResource.value() ?? [],
  );
  readonly isContributionsLoading =
    this.#contributionsResource.isInitialLoading;

  // Sorties d'argent (PUL-329) — chargées en parallèle de la progression et des
  // contributions, avec leurs propres états pour qu'une erreur ici n'emporte pas
  // le reste du détail.
  readonly #withdrawalsResource = this.#forGoal(
    'withdrawals',
    this.#selectedGoalId,
    (goalId) => this.#api.getWithdrawals$(goalId),
  );

  readonly withdrawals = computed<SavingsGoalWithdrawal[]>(
    () => this.#withdrawalsResource.value()?.data ?? [],
  );
  readonly plannedWithdrawals = computed<SavingsGoalPlannedWithdrawal[]>(
    () => this.#withdrawalsResource.value()?.planned ?? [],
  );
  readonly planOnlyWithdrawals = computed<SavingsGoalPlanOnlyWithdrawal[]>(
    () => this.#withdrawalsResource.value()?.planOnly ?? [],
  );
  readonly isWithdrawalsLoading = this.#withdrawalsResource.isInitialLoading;
  readonly withdrawalsError = this.#withdrawalsResource.error;

  reloadWithdrawals(): void {
    this.#withdrawalsResource.reload();
  }

  setSelectedGoalId(id: string | null): void {
    this.#selectedGoalId.set(id);
  }

  reloadProgress(): void {
    this.#progressResource.reload();
  }

  // Arrêt de génération (PUL-285 CA5/CA8) — candidates advisory quand
  // l'objectif n'est pas ACTIVE : prévisions liées futures figeables/retirables.
  readonly #futureLinesResource = this.#forGoal(
    'future-lines',
    computed(() => {
      const goal = this.selectedGoal();
      return goal && goal.status !== 'ACTIVE' ? goal.id : null;
    }),
    (goalId) => this.#api.getFutureLines$(goalId).pipe(map((res) => res.data)),
  );

  readonly futureLines = computed<SavingsGoalFutureLine[]>(
    () => this.#futureLinesResource.value() ?? [],
  );

  /**
   * Fresh advisory list for a post-transition prompt. Writes the result into
   * the resource's cache key so the re-entry card and the dialog share one
   * server truth instead of issuing parallel GETs.
   */
  async fetchFutureLines(
    goalId: string,
    targetDate?: string,
  ): Promise<SavingsGoalFutureLine[]> {
    const lines = await firstValueFrom(
      this.#api
        .getFutureLines$(goalId, targetDate)
        .pipe(map((res) => res.data ?? [])),
    );
    if (targetDate === undefined) {
      this.#cache.set(['savings-goals', 'future-lines', goalId], lines);
    }
    return lines;
  }

  async applyGenerationStop(
    goalId: string,
    decision: SavingsGoalGenerationStop,
  ): Promise<{ affectedCount: number }> {
    try {
      const { data } = await firstValueFrom(
        this.#api.applyGenerationStop$(goalId, decision),
      );
      return data;
    } finally {
      // A refusal writes nothing, but says the lines shown have moved since.
      this.#cache.written();
    }
  }

  async applyPlan(
    goalId: string,
    plan: SavingsGoalPlanApply,
  ): Promise<SavingsGoalPlanApplyResponse['data']> {
    try {
      const { data } = await firstValueFrom(this.#api.applyPlan$(goalId, plan));
      return data;
    } finally {
      // The missing months may be created before the amounts are refused.
      this.#cache.written();
    }
  }

  refresh(): void {
    this.savingsGoals.reload();
  }

  async addGoal(goal: SavingsGoalCreate): Promise<SavingsGoal> {
    let response: SavingsGoalResponse;
    try {
      response = await firstValueFrom(this.#api.create$(goal));
    } catch (error) {
      if (
        isApiError(error) &&
        error.code ===
          API_ERROR_CODES.SAVINGS_GOAL_BASELINE_RECALCULATION_FAILED
      ) {
        this.#cache.written();
      }
      throw error;
    }
    this.#cache.written();
    this.savingsGoals.update((goals) => [...(goals ?? []), response.data]);
    return response.data;
  }

  async editGoal(id: string, updates: SavingsGoalUpdate): Promise<SavingsGoal> {
    const { reconciliation, ...patch } = updates;
    const previous = this.goals().find((goal) => goal.id === id);
    if (previous) this.#put({ ...previous, ...patch });

    let response: SavingsGoalResponse;
    try {
      response = await firstValueFrom(this.#api.update$(id, updates));
    } catch (error) {
      if (previous) this.#put(previous);
      if (
        reconciliation &&
        isApiError(error) &&
        error.code ===
          API_ERROR_CODES.SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED
      ) {
        this.#cache.written();
      }
      throw error;
    }
    this.#cache.written();
    this.#put(response.data);
    return response.data;
  }

  async fetchDeletionImpact(id: string): Promise<SavingsGoalDeletionImpact> {
    return firstValueFrom(
      this.#api.getDeletionImpact$(id).pipe(map((response) => response.data)),
    );
  }

  async deleteGoal(
    id: string,
    command: SavingsGoalDeletionCommand,
  ): Promise<void> {
    try {
      await firstValueFrom(this.#api.applyDeletion$(id, command));
    } catch (error) {
      if (
        isApiError(error) &&
        error.code === API_ERROR_CODES.SAVINGS_GOAL_NOT_FOUND
      ) {
        this.#settleCommittedDeletion(id);
        return;
      }
      if (
        isApiError(error) &&
        error.code ===
          API_ERROR_CODES.SAVINGS_GOAL_DELETION_RECALCULATION_FAILED
      ) {
        this.#settleCommittedDeletion(id);
      }
      throw error;
    }
    this.#settleCommittedDeletion(id);
  }

  #settleCommittedDeletion(id: string): void {
    if (this.#selectedGoalId() === id) this.#selectedGoalId.set(null);
    this.savingsGoals.update((data) =>
      (data ?? []).filter((goal) => goal.id !== id),
    );
    this.#cache.written();
  }

  #put(goal: SavingsGoal): void {
    this.savingsGoals.update((goals) =>
      (goals ?? []).map((current) => (current.id === goal.id ? goal : current)),
    );
  }

  #forGoal<T extends object>(
    scope: string,
    goalId: Signal<string | null>,
    load: (goalId: string) => Observable<T>,
  ) {
    return cachedResource<T, { goalId: string }>({
      cache: this.#cache,
      cacheKey: (params) => ['savings-goals', scope, params.goalId],
      params: () => {
        const id = goalId();
        return id ? { goalId: id } : undefined;
      },
      loader: ({ params }) => load(params.goalId),
    });
  }
}

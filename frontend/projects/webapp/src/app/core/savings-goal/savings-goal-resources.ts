import { inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { map } from 'rxjs';
import { MoneyCache } from '../cache/money-cache';
import { SavingsGoalApi } from './savings-goal-api';

export const SAVINGS_GOAL_LIST_KEY = ['savings-goals', 'list'];

/** Every goal of the account. Nothing is asked while `isNeeded` is false. */
export function injectSavingsGoalListResource(
  isNeeded: () => boolean = () => true,
) {
  const api = inject(SavingsGoalApi);
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: SAVINGS_GOAL_LIST_KEY,
    params: () => (isNeeded() ? {} : undefined),
    loader: () => api.getAll$().pipe(map((response) => response.data)),
  });
}

/** What the server computes for one goal. Nothing is asked while the id is missing. */
export function injectSavingsGoalProgressResource(
  goalId: () => string | null | undefined,
) {
  const api = inject(SavingsGoalApi);
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: (params: { goalId: string }) => [
      'savings-goals',
      'progress',
      params.goalId,
    ],
    params: () => {
      const id = goalId();
      return id ? { goalId: id } : undefined;
    },
    loader: ({ params }) =>
      api.getProgress$(params.goalId).pipe(map((response) => response.data)),
  });
}

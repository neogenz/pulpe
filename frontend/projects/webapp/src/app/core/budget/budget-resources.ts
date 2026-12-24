import { inject } from '@angular/core';
import { cachedResource } from 'ngx-ziflux';
import { MoneyCache } from '../cache/money-cache';
import { BudgetApi } from './budget-api';

export const BUDGET_LIST_KEY = ['budget', 'list'];
export const budgetDetailsKey = (budgetId: string): string[] => [
  'budget',
  'details',
  budgetId,
];

/** Every month of the account, oldest first. Nothing is asked while `isNeeded` is false. */
export function injectBudgetListResource(isNeeded: () => boolean = () => true) {
  const api = inject(BudgetApi);
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: BUDGET_LIST_KEY,
    params: () => (isNeeded() ? {} : undefined),
    loader: () => api.getAllBudgets$(),
  });
}

/** One month with its movements. Nothing is asked while the id is missing. */
export function injectBudgetDetailsResource(
  budgetId: () => string | null | undefined,
) {
  const api = inject(BudgetApi);
  return cachedResource({
    cache: inject(MoneyCache),
    cacheKey: (params: { budgetId: string }) =>
      budgetDetailsKey(params.budgetId),
    params: () => {
      const id = budgetId();
      return id ? { budgetId: id } : undefined;
    },
    // The Observable itself, not a promise: it lets the resource cancel the request when the month changes.
    loader: ({ params }) => api.getBudgetWithDetails$(params.budgetId),
  });
}

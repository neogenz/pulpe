import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { BUDGET_LIST_KEY, BudgetApi } from '@core/budget';
import { MoneyCache } from '@core/cache/money-cache';
import { Logger } from '@core/logging/logger';
import { ROUTES } from '@core/routing/routes-constants';
import type { Budget } from 'pulpe-shared';
import { firstValueFrom } from 'rxjs';

export const hasBudgetGuard: CanActivateFn = async () => {
  const budgetApi = inject(BudgetApi);
  const router = inject(Router);
  const logger = inject(Logger);

  const redirectToCompleteProfile = () =>
    router.createUrlTree(['/', ROUTES.COMPLETE_PROFILE]);

  const cached = inject(MoneyCache).get<Budget[]>(BUDGET_LIST_KEY);

  // Trust fresh data always; trust stale true (budgets don't disappear); revalidate stale false
  if (cached?.data.length) return true;
  if (cached?.fresh) return redirectToCompleteProfile();

  try {
    const hasBudget = await firstValueFrom(budgetApi.checkBudgetExists$());
    return hasBudget ? true : redirectToCompleteProfile();
  } catch (error) {
    logger.error(
      'hasBudgetGuard: API error, redirecting to complete-profile (fail-closed)',
      error,
    );
    return redirectToCompleteProfile();
  }
};

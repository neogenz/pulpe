import { effect, inject, Service, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { type Budget } from 'pulpe-shared';
import { AuthStore } from '../auth/auth-store';
import { BudgetApi, toBudgetDetailsViewModel } from '../budget/budget-api';
import { ClientKeyService } from '../encryption/client-key.service';
import { DemoModeService } from '../demo/demo-mode.service';
import { Logger } from '../logging/logger';

/**
 * Preloads critical data immediately after authentication.
 * Uses effect() to react to isAuthenticated + hasClientKey — fires once
 * both conditions are met (after vault code entry or demo mode).
 *
 * Must be instantiated at app startup via provideAppInitializer.
 *
 * Note: UserSettingsStore is NOT preloaded here — its internal resource()
 * auto-loads when isReady becomes true (same condition as this effect),
 * so calling initialize() would cause a duplicate request.
 */
@Service()
export class PreloadService {
  readonly #authStore = inject(AuthStore);
  readonly #budgetApi = inject(BudgetApi);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #demoMode = inject(DemoModeService);
  readonly #logger = inject(Logger);

  readonly #hasPreloaded = signal(false);

  reset(): void {
    this.#hasPreloaded.set(false);
  }

  constructor() {
    effect(() => {
      const isReady =
        this.#authStore.isAuthenticated() &&
        (this.#clientKeyService.hasClientKey() || this.#demoMode.isDemoMode());

      if (!isReady) return;
      if (untracked(this.#hasPreloaded)) {
        // A read refused with the old key stays in error until its cache is
        // invalidated. The savings goals and the assets follow the budgets.
        untracked(() => this.#budgetApi.cache.invalidate(['budget']));
        return;
      }
      this.#hasPreloaded.set(true);
      untracked(() => this.#preloadCriticalData());
    });
  }

  async #preloadCriticalData(): Promise<void> {
    this.#logger.debug('[PreloadService] Preloading critical data');

    await this.#budgetApi.cache
      .prefetch(['budget', 'list'], () =>
        firstValueFrom(this.#budgetApi.getAllBudgets$()),
      )
      .catch((error) => {
        this.#logger.warn(
          '[PreloadService] Failed to preload getAllBudgets',
          error,
        );
      });

    this.#prefetchCurrentMonthDetails();
  }

  #prefetchCurrentMonthDetails(): void {
    const cached = this.#budgetApi.cache.get<Budget[]>(['budget', 'list']);
    if (!cached) return;

    const budgets = cached.data;
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    const currentBudget = budgets.find(
      (b) => b.month === currentMonth && b.year === currentYear,
    );

    if (!currentBudget) return;

    // Prefetch current month's details (fire-and-forget, deduped)
    this.#budgetApi.cache
      .prefetch(['budget', 'details', currentBudget.id], async () =>
        toBudgetDetailsViewModel(
          await firstValueFrom(
            this.#budgetApi.getBudgetWithDetails$(currentBudget.id),
          ),
        ),
      )
      .catch((error) => {
        this.#logger.warn(
          '[PreloadService] Failed to prefetch current month details',
          error,
        );
      });
  }
}

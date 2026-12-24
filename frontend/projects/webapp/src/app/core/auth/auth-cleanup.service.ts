import { Service, inject } from '@angular/core';

import { AssetApi } from '@core/asset/asset-api';
import { BudgetApi } from '@core/budget';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { ClientKeyService } from '@core/encryption';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { TagApi } from '@core/tag/tag-api';
import { McpApi } from '@core/mcp/mcp-api';
import { FirstTransactionTracker } from '@core/transaction/first-transaction-tracker';

import { DemoModeService } from '../demo/demo-mode.service';
import { PreloadService } from '../preload/preload.service';
import { PostHogService } from '../analytics/posthog';
import { StorageService } from '../storage';
import { UserSettingsStore } from '../user-settings/user-settings-store';
import { Logger } from '../logging/logger';

@Service()
export class AuthCleanupService {
  readonly #budgetApi = inject(BudgetApi);
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #savingsGoalApi = inject(SavingsGoalApi);
  readonly #assetApi = inject(AssetApi);
  readonly #tagApi = inject(TagApi);
  readonly #mcpApi = inject(McpApi);
  readonly #firstTransactionTracker = inject(FirstTransactionTracker);
  readonly #demoModeService = inject(DemoModeService);
  readonly #preloadService = inject(PreloadService);
  readonly #postHogService = inject(PostHogService);
  readonly #storageService = inject(StorageService);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #logger = inject(Logger);

  performCleanup(): void {
    this.#safeCleanup(
      () => this.#clientKeyService.clearPreservingDeviceTrust(),
      'client key',
    );
    this.#safeCleanup(
      () => this.#demoModeService.deactivateDemoMode(),
      'demo mode',
    );
    this.#safeCleanup(() => this.#budgetApi.cache.clear(), 'budget data cache');
    this.#safeCleanup(
      () => this.#budgetTemplatesApi.cache.clear(),
      'templates data cache',
    );
    this.#safeCleanup(
      () => this.#savingsGoalApi.cache.clear(),
      'savings goals data cache',
    );
    this.#safeCleanup(() => this.#assetApi.cache.clear(), 'assets data cache');
    this.#safeCleanup(() => this.#tagApi.cache.clear(), 'tags data cache');
    this.#safeCleanup(
      () => this.#mcpApi.cache.clear(),
      'MCP connections cache',
    );
    this.#safeCleanup(
      () => this.#firstTransactionTracker.reset(),
      'first transaction state',
    );
    this.#safeCleanup(() => this.#preloadService.reset(), 'preload state');
    this.#safeCleanup(() => this.#userSettingsStore.reset(), 'user settings');
    this.#safeCleanup(() => this.#postHogService.reset(), 'PostHog');
    this.#safeCleanup(() => this.#storageService.clearAllUserData(), 'storage');
  }

  #safeCleanup(operation: () => void, name: string): void {
    try {
      operation();
    } catch (error) {
      this.#logger.error(`Cleanup failed: ${name}`, { error });
    }
  }
}

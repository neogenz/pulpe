import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  type BudgetTemplateCreateFromOnboarding,
  budgetTemplateCreateFromOnboardingSchema,
  budgetTemplateCreateResponseSchema,
  getBudgetPeriodForDate,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { BUDGET_LIST_KEY, BudgetApi } from '@core/budget';
import { MoneyCache } from '@core/cache/money-cache';
import { Logger } from '@core/logging/logger';

// Current budget period plus the twelve periods shown by the projection.
const INITIAL_BUDGET_MONTHS = 13;

/** A step of the setup failed, and `messageKey` is the text that says which. */
export class ProfileSetupError extends Error {
  constructor(readonly messageKey: string) {
    super(messageKey);
  }
}

@Service()
export class ProfileSetupService {
  readonly #api = inject(ApiClient);
  readonly #budgetApi = inject(BudgetApi);
  readonly #cache = inject(MoneyCache);
  readonly #logger = inject(Logger);

  async createInitialBudget(
    template: BudgetTemplateCreateFromOnboarding,
    payDayOfMonth: number | null,
  ): Promise<void> {
    const templateId = await this.#createTemplate(template);
    await this.#generateBudgets(templateId, payDayOfMonth);

    this.#cache.written();
    await this.#cache
      .prefetch(BUDGET_LIST_KEY, () =>
        firstValueFrom(this.#budgetApi.getAllBudgets$()),
      )
      .catch((error: unknown) => {
        this.#logger.warn(
          '[ProfileSetupService] Failed to prefetch budget list after onboarding',
          error,
        );
      });
  }

  async #createTemplate(
    template: BudgetTemplateCreateFromOnboarding,
  ): Promise<string> {
    try {
      const response = await firstValueFrom(
        this.#api.post$(
          '/budget-templates/from-onboarding',
          template,
          budgetTemplateCreateResponseSchema,
          budgetTemplateCreateFromOnboardingSchema,
        ),
      );
      return response.data.template.id;
    } catch (error: unknown) {
      this.#logger.error('Template creation failed:', error);
      throw new ProfileSetupError('completeProfile.templateCreateError');
    }
  }

  async #generateBudgets(
    templateId: string,
    payDayOfMonth: number | null,
  ): Promise<void> {
    const { month, year } = getBudgetPeriodForDate(new Date(), payDayOfMonth);
    try {
      await firstValueFrom(
        this.#budgetApi.generateBudgets$({
          templateId,
          startMonth: month,
          startYear: year,
          count: INITIAL_BUDGET_MONTHS,
        }),
      );
    } catch (error: unknown) {
      this.#logger.error('Budget generation failed:', error);
      await this.#cleanupOrphanTemplate(templateId);
      throw new ProfileSetupError('completeProfile.budgetGenerateError');
    }
  }

  async #cleanupOrphanTemplate(templateId: string): Promise<void> {
    try {
      await firstValueFrom(
        this.#api.deleteVoid$(`/budget-templates/${templateId}`),
      );
    } catch (error: unknown) {
      this.#logger.warn(
        '[ProfileSetupService] Failed to clean up orphan onboarding template',
        error,
      );
    }
  }
}

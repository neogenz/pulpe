import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { TemplateUsageBudget } from '../domain/budget-template.entity';

export interface TemplateUsage {
  isUsed: boolean;
  budgetCount: number;
  budgets: TemplateUsageBudget[];
}

@Injectable()
export class CheckTemplateUsageUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(CheckTemplateUsageUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<TemplateUsage> {
    const startTime = Date.now();

    await this.repo.validateAccess(id, user.id);
    const budgets = await this.repo.fetchTemplateBudgets(id);

    this.logger.info(
      {
        operation: 'checkTemplateUsage',
        userId: user.id,
        entityId: id,
        duration: Date.now() - startTime,
        budgetCount: budgets.length,
      },
      'Template usage checked successfully',
    );

    return {
      isUsed: budgets.length > 0,
      budgetCount: budgets.length,
      budgets,
    };
  }
}

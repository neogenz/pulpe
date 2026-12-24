import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetTemplateDeleteResponse } from 'pulpe-shared';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';

@Injectable()
export class RemoveTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(RemoveTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
  ): Promise<BudgetTemplateDeleteResponse> {
    const startTime = Date.now();

    await this.repo.validateAccess(id, user.id);

    BudgetTemplateInvariants.validateTemplateNotUsed(
      id,
      await this.repo.fetchTemplateBudgets(id),
    );

    await this.repo.delete(id);

    this.logger.info(
      {
        operation: 'remove',
        userId: user.id,
        entityId: id,
        duration: Date.now() - startTime,
      },
      'Template deleted successfully',
    );

    return { success: true, message: 'Template deleted successfully' };
  }
}

import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { BudgetTemplate } from '../domain/budget-template.entity';

@Injectable()
export class FindTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(FindTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<BudgetTemplate> {
    const startTime = Date.now();

    const data = await this.repo.validateAccess(id, user.id);

    this.logger.info(
      {
        operation: 'findOne',
        userId: user.id,
        entityId: id,
        duration: Date.now() - startTime,
      },
      'Template retrieved successfully',
    );

    return data;
  }
}

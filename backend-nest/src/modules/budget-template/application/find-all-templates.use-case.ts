import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { BudgetTemplate } from '../domain/budget-template.entity';

@Injectable()
export class FindAllTemplatesUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(FindAllTemplatesUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<BudgetTemplate[]> {
    const startTime = Date.now();

    const data = await this.repo.findAllForUser(user.id);

    this.logger.info(
      {
        operation: 'findAll',
        userId: user.id,
        duration: Date.now() - startTime,
        count: data.length,
      },
      'Templates retrieved successfully',
    );

    return data;
  }
}

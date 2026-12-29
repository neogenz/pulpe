import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetTemplateUpdate } from 'pulpe-shared';
import { assertNameNotBlank } from '@common/utils/required-name';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { BudgetTemplate } from '../domain/budget-template.entity';

@Injectable()
export class UpdateTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(UpdateTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: BudgetTemplateUpdate,
    user: AuthenticatedUser,
  ): Promise<BudgetTemplate> {
    const startTime = Date.now();

    await this.repo.validateAccess(id, user.id);
    assertNameNotBlank(dto.name);

    if (dto.isDefault) {
      await this.repo.resetDefaultTemplates(user.id, id);
    }

    const data = await this.repo.update(id, dto);

    this.logger.info(
      {
        operation: 'update',
        userId: user.id,
        entityId: id,
        duration: Date.now() - startTime,
      },
      'Template updated successfully',
    );

    return data;
  }
}

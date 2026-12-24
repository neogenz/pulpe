import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { TemplateLine } from '../domain/budget-template.entity';

@Injectable()
export class FindTemplateLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(FindTemplateLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    lineId: string,
    user: AuthenticatedUser,
  ): Promise<TemplateLine> {
    const startTime = Date.now();

    const { line, templateUserId } = await this.repo.findLineById(lineId);

    if (templateUserId !== user.id) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TEMPLATE_LINE_ACCESS_FORBIDDEN,
        { id: lineId },
      );
    }

    this.logger.info(
      {
        operation: 'findTemplateLine',
        userId: user.id,
        entityId: lineId,
        duration: Date.now() - startTime,
      },
      'Template line retrieved successfully',
    );

    return line;
  }
}

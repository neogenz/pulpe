import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { fxOrNull } from '@common/utils/currency-metadata.mapper';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import type { TemplateWithLines } from '../domain/budget-template.entity';

/**
 * Copies a template and every line, tags included, under a new name. The copy
 * is never the default. It copies at repository level on purpose: each line
 * keeps its historical FX rate, which the create path would re-fetch.
 */
@Injectable()
export class DuplicateTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    @InjectPinoLogger(DuplicateTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    sourceId: string,
    name: string,
    user: AuthenticatedUser,
  ): Promise<TemplateWithLines> {
    const startTime = Date.now();

    const source = await this.repo.validateAccess(sourceId, user.id);
    BudgetTemplateInvariants.validateTemplateLimit(
      await this.repo.countForUser(user.id),
    );
    const sourceLines = await this.repo.findLinesByTemplateId(sourceId);

    const template = await this.repo.createTemplateWithLines({
      userId: user.id,
      name,
      description: source.description,
      isDefault: false,
      lines: sourceLines.map(
        ({
          id: _id,
          templateId: _templateId,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          ...line
        }) => ({ ...line, ...fxOrNull(line) }),
      ),
    });
    const lines = await this.repo.findLinesByTemplateId(template.id);

    this.logger.info(
      {
        operation: 'duplicate',
        userId: user.id,
        entityId: template.id,
        sourceId,
        duration: Date.now() - startTime,
      },
      'Template duplicated successfully',
    );

    return { template, lines };
  }
}

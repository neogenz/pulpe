import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { separatedAccountIds, splitBySide } from 'pulpe-shared';
import type { TemplateLinesBySide } from '../domain/budget-template.entity';

@Injectable()
export class FindTemplateLinesUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly userRepo: SupabaseUserRepository,
    @InjectPinoLogger(FindTemplateLinesUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    templateId: string,
    user: AuthenticatedUser,
  ): Promise<TemplateLinesBySide> {
    const startTime = Date.now();

    await this.repo.validateAccess(templateId, user.id);
    const [allLines, accounts] = await Promise.all([
      this.repo.findLinesByTemplateId(templateId),
      this.userRepo.findSideAccounts(),
    ]);
    const { budget, separated } = splitBySide(
      allLines,
      [],
      separatedAccountIds(accounts),
    );
    const names = new Map(accounts.map((a) => [a.id, a.name]));
    const separatedAccounts = [...separated]
      .map(([accountId, section]) => ({
        accountId,
        accountName: names.get(accountId) ?? '',
        lines: section.budgetLines,
      }))
      .sort((a, b) => a.accountName.localeCompare(b.accountName, 'fr'));
    const lines = budget.budgetLines;

    this.logger.info(
      {
        operation: 'findTemplateLines',
        userId: user.id,
        entityId: templateId,
        duration: Date.now() - startTime,
        lineCount: allLines.length,
      },
      'Template lines retrieved successfully',
    );

    return { lines, separatedAccounts };
  }
}

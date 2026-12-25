import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetTemplateCreate } from 'pulpe-shared';
import { assertNameNotBlank } from '@common/utils/required-name';
import { CurrencyService } from '@modules/currency/currency.service';
import { readOnce, resolveAccountForCreate } from '@common/utils/side-accounts';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import {
  toTemplateLineCreateInput,
  type TemplateWithLines,
} from '../domain/budget-template.entity';

@Injectable()
export class CreateTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly userRepo: SupabaseUserRepository,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(CreateTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: BudgetTemplateCreate,
    user: AuthenticatedUser,
  ): Promise<TemplateWithLines> {
    const startTime = Date.now();

    assertNameNotBlank(dto.name);
    dto.lines.forEach((line) => BudgetTemplateInvariants.validateLine(line));

    const loadAccounts = readOnce(() => this.userRepo.findSideAccounts());
    for (const line of dto.lines) {
      await resolveAccountForCreate(loadAccounts, line, {
        operation: 'create',
      });
    }

    const overriddenLines = await Promise.all(
      dto.lines.map((line) => this.currencyService.overrideExchangeRate(line)),
    );

    // The database enforces the limit too late for this case: a refused
    // template must not unset the current default.
    if (dto.isDefault) {
      BudgetTemplateInvariants.validateTemplateLimit(
        await this.repo.countForUser(user.id),
      );
      await this.repo.resetDefaultTemplates(user.id, null);
    }

    const created = await this.repo.createTemplateWithLines({
      userId: user.id,
      name: dto.name,
      description: dto.description,
      isDefault: dto.isDefault,
      lines: overriddenLines.map(toTemplateLineCreateInput),
    });

    this.logger.info(
      {
        operation: 'create',
        userId: user.id,
        entityId: created.template.id,
        duration: Date.now() - startTime,
      },
      'Template created successfully',
    );

    return created;
  }
}

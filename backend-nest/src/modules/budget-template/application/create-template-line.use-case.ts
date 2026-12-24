import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TemplateLineCreateWithoutTemplateId } from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import {
  toTemplateLineCreateInput,
  type TemplateLine,
} from '../domain/budget-template.entity';

@Injectable()
export class CreateTemplateLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(CreateTemplateLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    templateId: string,
    dto: TemplateLineCreateWithoutTemplateId,
    user: AuthenticatedUser,
  ): Promise<TemplateLine> {
    const startTime = Date.now();

    await this.repo.validateAccess(templateId, user.id);
    BudgetTemplateInvariants.validateLine(dto);
    const converted = await this.currencyService.overrideExchangeRate(dto);

    await assertAccountChoice(
      () => this.repo.findSideAccounts(),
      converted.accountId,
      null,
      { operation: 'createTemplateLine' },
    );

    await assertCounterpartChoice(
      () => this.repo.findSideAccounts(),
      {
        kind: converted.kind,
        accountId: converted.accountId ?? null,
        assetId: converted.assetId ?? null,
      },
      null,
      { operation: 'createTemplateLine' },
    );

    const line = await this.repo.insertLine({
      templateId,
      ...toTemplateLineCreateInput(converted),
    });

    this.logger.info(
      {
        operation: 'createTemplateLine',
        userId: user.id,
        entityId: templateId,
        duration: Date.now() - startTime,
        lineId: line.id,
      },
      'Template line created successfully',
    );

    return line;
  }
}

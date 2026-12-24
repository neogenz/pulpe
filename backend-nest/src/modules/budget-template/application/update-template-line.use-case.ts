import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TemplateLineUpdate } from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { linkPatchForKind } from '@common/utils/line-link';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import type { TemplateLine } from '../domain/budget-template.entity';

@Injectable()
export class UpdateTemplateLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(UpdateTemplateLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    lineId: string,
    dto: TemplateLineUpdate,
    user: AuthenticatedUser,
  ): Promise<TemplateLine> {
    const startTime = Date.now();

    const currentLine = await this.repo.findLineById(lineId);
    BudgetTemplateInvariants.validateLine(dto);
    const converted = await this.currencyService.overrideExchangeRate(dto);

    await assertAccountChoice(
      () => this.repo.findSideAccounts(),
      converted.accountId,
      currentLine.accountId,
      { operation: 'updateTemplateLine', entityId: lineId },
    );

    const patch = {
      ...converted,
      ...linkPatchForKind(converted, currentLine.kind),
    };
    await assertCounterpartChoice(
      () => this.repo.findSideAccounts(),
      {
        kind: patch.kind ?? currentLine.kind,
        accountId:
          patch.accountId === undefined
            ? currentLine.accountId
            : patch.accountId,
        assetId:
          patch.assetId === undefined ? currentLine.assetId : patch.assetId,
      },
      currentLine,
      { operation: 'updateTemplateLine', entityId: lineId },
    );

    const line = await this.repo.updateLine(lineId, patch);

    this.logger.info(
      {
        operation: 'updateTemplateLine',
        userId: user.id,
        entityId: lineId,
        duration: Date.now() - startTime,
      },
      'Template line updated successfully',
    );

    return line;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  type TemplateLineUpdate,
  templateLineUpdateSchema,
} from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import { assetIdPatchForKind } from '@common/utils/asset-link';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { savingsGoalIdPatchForKind } from '@common/utils/savings-goal-link';
import {
  BUDGET_TEMPLATE_REPOSITORY,
  type BudgetTemplateRepositoryPort,
} from '../domain/ports/budget-template-repository.port';
import type { TemplateLine } from '../domain/budget-template.entity';

@Injectable()
export class UpdateTemplateLineUseCase {
  constructor(
    @Inject(BUDGET_TEMPLATE_REPOSITORY)
    private readonly repo: BudgetTemplateRepositoryPort,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(UpdateTemplateLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    lineId: string,
    updateDto: TemplateLineUpdate,
    user: AuthenticatedUser,
  ): Promise<TemplateLine> {
    const startTime = Date.now();

    const currentLine = await this.repo.validateLineAccess(lineId, user.id);
    let validated = templateLineUpdateSchema.parse(updateDto);
    validated = await this.currencyService.overrideExchangeRate(validated);

    await assertAccountChoice(
      () => this.repo.findSideAccounts(),
      validated.accountId,
      currentLine.accountId,
      { operation: 'updateTemplateLine', userId: user.id, entityId: lineId },
    );

    const assetId = assetIdPatchForKind(
      validated.kind,
      currentLine.kind,
      validated.assetId,
    );
    await assertCounterpartChoice(
      () => this.repo.findSideAccounts(),
      {
        kind: validated.kind ?? currentLine.kind,
        accountId:
          validated.accountId === undefined
            ? (currentLine.accountId ?? null)
            : validated.accountId,
        assetId:
          assetId === undefined ? (currentLine.assetId ?? null) : assetId,
      },
      currentLine,
      { operation: 'updateTemplateLine', userId: user.id, entityId: lineId },
    );

    const effectiveKind =
      validated.kind ??
      (validated.savingsGoalId !== undefined ? currentLine.kind : undefined);

    const line = await this.repo.updateLine(lineId, {
      savingsGoalId: savingsGoalIdPatchForKind(
        effectiveKind,
        validated.savingsGoalId,
      ),
      // Absent key keeps the asset; a kind change without a new one clears it.
      assetId,
      // Absent key keeps the account (CA26), whatever the kind.
      accountId: validated.accountId,
      name: validated.name,
      amount: validated.amount,
      originalAmount: validated.originalAmount,
      originalCurrency: validated.originalCurrency,
      targetCurrency: validated.targetCurrency,
      exchangeRate: validated.exchangeRate,
      kind: validated.kind,
      recurrence: validated.recurrence,
      description: validated.description,
      tagIds: validated.tagIds,
    });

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

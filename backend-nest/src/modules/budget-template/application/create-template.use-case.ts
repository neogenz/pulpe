import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  type BudgetTemplateCreate,
  type TemplateLineCreateWithoutTemplateId,
  budgetTemplateCreateSchema,
} from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import { assertAccountChoice } from '@common/utils/side-accounts';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import {
  BUDGET_TEMPLATE_REPOSITORY,
  type BudgetTemplateRepositoryPort,
} from '../domain/ports/budget-template-repository.port';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import type {
  TemplateLineRpcInput,
  TemplateWithLines,
} from '../domain/budget-template.entity';

@Injectable()
export class CreateTemplateUseCase {
  constructor(
    @Inject(BUDGET_TEMPLATE_REPOSITORY)
    private readonly repo: BudgetTemplateRepositoryPort,
    private readonly currencyService: CurrencyService,
    @InjectInfoLogger(CreateTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    createDto: BudgetTemplateCreate,
    user: AuthenticatedUser,
  ): Promise<TemplateWithLines> {
    const startTime = Date.now();

    const validated = budgetTemplateCreateSchema.parse(createDto);

    const count = await this.repo.countForUser(user.id);
    BudgetTemplateInvariants.validateTemplateLimit(count);

    if (validated.isDefault) {
      await this.repo.resetDefaultTemplates(user.id, null);
    }

    if (validated.lines.some((line) => line.accountId != null)) {
      const accounts = await this.repo.findSideAccounts();
      for (const line of validated.lines) {
        await assertAccountChoice(async () => accounts, line.accountId, null, {
          operation: 'create',
          userId: user.id,
        });
      }
    }

    const overriddenLines = await Promise.all(
      validated.lines.map((line) =>
        this.currencyService.overrideExchangeRate(line),
      ),
    );

    const template = await this.repo.createTemplateWithLines({
      userId: user.id,
      name: validated.name,
      description: validated.description,
      isDefault: validated.isDefault ?? false,
      lines: overriddenLines.map((line) => this.toRpcInput(line)),
    });

    const lines = await this.repo.findLinesByTemplateId(template.id);

    this.logger.info(
      {
        operation: 'create',
        userId: user.id,
        entityId: template.id,
        duration: Date.now() - startTime,
      },
      'Template created successfully',
    );

    return { template, lines };
  }

  private toRpcInput(
    line: TemplateLineCreateWithoutTemplateId,
  ): TemplateLineRpcInput {
    return {
      savingsGoalId: savingsGoalIdForKind(line.kind, line.savingsGoalId),
      assetId: line.assetId,
      accountId: line.accountId,
      tagIds: line.tagIds ?? [],
      name: line.name,
      amount: line.amount,
      kind: line.kind,
      recurrence: line.recurrence,
      description: line.description ?? '',
      originalAmount: line.originalAmount ?? null,
      originalCurrency: line.originalCurrency ?? null,
      targetCurrency: line.targetCurrency ?? null,
      exchangeRate: line.exchangeRate ?? null,
    };
  }
}

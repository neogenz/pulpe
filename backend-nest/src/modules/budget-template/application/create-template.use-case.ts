import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  type BudgetTemplateCreate,
  type TemplateLineCreateWithoutTemplateId,
  budgetTemplateCreateSchema,
} from 'pulpe-shared';
import type { ClearableFx } from '@common/utils/currency-metadata.mapper';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import type {
  TemplateLineRpcInput,
  TemplateWithLines,
} from '../domain/budget-template.entity';

@Injectable()
export class CreateTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly currencyService: CurrencyService,
    @InjectPinoLogger(CreateTemplateUseCase.name)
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

    if (
      validated.lines.some(
        (line) => line.accountId != null || line.assetId != null,
      )
    ) {
      const accounts = await this.repo.findSideAccounts();
      const context = { operation: 'create' };
      for (const line of validated.lines) {
        await assertAccountChoice(
          async () => accounts,
          line.accountId,
          null,
          context,
        );
        await assertCounterpartChoice(
          async () => accounts,
          {
            kind: line.kind,
            accountId: line.accountId ?? null,
            assetId: line.assetId ?? null,
          },
          null,
          context,
        );
      }
    }

    const overriddenLines = await Promise.all(
      validated.lines.map((line) =>
        this.currencyService.overrideExchangeRate(line),
      ),
    );

    // After every check and rate fetch: a refused template must not unset the current default.
    if (validated.isDefault) {
      await this.repo.resetDefaultTemplates(user.id, null);
    }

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
    line: ClearableFx<TemplateLineCreateWithoutTemplateId>,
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

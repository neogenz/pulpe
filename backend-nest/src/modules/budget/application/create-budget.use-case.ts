import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { BudgetCreate } from 'pulpe-shared';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import { recalculateAfterCommit } from './recalculate-after-commit';
import type { Budget } from '../domain/budget.entity';

@Injectable()
export class CreateBudgetUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(CreateBudgetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(dto: BudgetCreate, user: AuthenticatedUser): Promise<Budget> {
    this.validateNotTooFarAhead(dto.month, dto.year);

    const startTime = Date.now();
    this.logger.info(
      {
        userId: user.id,
        templateId: dto.templateId,
        period: `${dto.month}/${dto.year}`,
        operation: 'budget.create.start',
      },
      'Starting budget creation from template',
    );

    const budget = await this.createFromTemplate(dto, user);
    const [recalculated] = await recalculateAfterCommit(
      this.budgetRecalculation,
      [budget.id],
      ERROR_DEFINITIONS.BUDGET_CREATE_FAILED,
      {
        operation: 'budget.create.recalcAfterRpc',
        budgetId: budget.id,
        templateId: dto.templateId,
      },
    );

    this.logger.info(
      {
        userId: user.id,
        budgetId: budget.id,
        templateId: dto.templateId,
        period: `${dto.month}/${dto.year}`,
        duration: Date.now() - startTime,
        operation: 'budget.create.success',
      },
      'Budget created from template with atomic transaction',
    );

    return { ...budget, endingBalance: recalculated?.endingBalance };
  }

  private async createFromTemplate(
    dto: BudgetCreate,
    user: AuthenticatedUser,
  ): Promise<Budget> {
    const { month, year, description, templateId } = dto;
    try {
      const [budget] = await this.repo.createBudgetsFromTemplate({
        userId: user.id,
        templateId,
        periods: [{ month, year, description }],
      });
      return budget;
    } catch (error) {
      throw this.mapPostgreSQLErrorToBusinessException(error, dto);
    }
  }

  private mapPostgreSQLErrorToBusinessException(
    error: unknown,
    { templateId, month, year }: BudgetCreate,
  ): BusinessException {
    if (error instanceof BusinessException) {
      return error;
    }

    const { code, message } = (error ?? {}) as {
      code?: string;
      message?: string;
    };
    const isRaisedWith = (text: string) =>
      code === 'P0001' && message?.includes(text);
    const context = { operation: 'budget.create', templateId };

    if (
      code === '23505' ||
      isRaisedWith('Budget already exists for this period')
    ) {
      return queryFailed(
        ERROR_DEFINITIONS.BUDGET_ALREADY_EXISTS,
        error,
        context,
        { month, year },
      );
    }
    if (
      code === '23503' ||
      isRaisedWith('Template not found') ||
      isRaisedWith('access denied')
    ) {
      return queryFailed(ERROR_DEFINITIONS.TEMPLATE_NOT_FOUND, error, context, {
        id: templateId,
      });
    }
    return queryFailed(ERROR_DEFINITIONS.BUDGET_CREATE_FAILED, error, context);
  }

  private validateNotTooFarAhead(month: number, year: number): void {
    const now = new Date();
    const maxFutureDate = new Date(now.getFullYear() + 2, now.getMonth());
    if (new Date(year, month - 1) > maxFutureDate) {
      throw new BusinessException(ERROR_DEFINITIONS.VALIDATION_FAILED, {
        reason: 'Budget date cannot be more than 2 years in the future',
      });
    }
  }
}

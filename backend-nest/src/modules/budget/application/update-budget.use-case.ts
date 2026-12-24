import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { type BudgetUpdate } from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '../domain/ports/budget-recalculation.port';
import { BudgetInvariants } from '../domain/budget.invariants';
import type { Budget, BudgetUpdatePatch } from '../domain/budget.entity';

@Injectable()
export class UpdateBudgetUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    private readonly cacheService: CacheService,
    @InjectPinoLogger(UpdateBudgetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: BudgetUpdate,
    user: AuthenticatedUser,
  ): Promise<Budget> {
    BudgetInvariants.validateUpdate(dto);

    if (dto.month && dto.year) {
      await this.validateNoDuplicatePeriod(dto.month, dto.year, id);
    }

    const patch = this.buildPatch(dto);
    const budget = await this.repo.updateBudget(id, patch);

    await this.budgetRecalculation.recalculate(id);
    await this.cacheService.invalidateForUser(user.id);

    this.logger.info(
      { budgetId: id, userId: user.id, operation: 'budget.update' },
      'Budget updated',
    );

    return budget;
  }

  private buildPatch(dto: BudgetUpdate): BudgetUpdatePatch {
    const patch: BudgetUpdatePatch = {};
    if (dto.month !== undefined) patch.month = dto.month;
    if (dto.year !== undefined) patch.year = dto.year;
    if (dto.description !== undefined) patch.description = dto.description;
    return patch;
  }

  private async validateNoDuplicatePeriod(
    month: number,
    year: number,
    excludeId: string,
  ): Promise<void> {
    const existingId = await this.repo.fetchBudgetIdByPeriodExcluding(
      month,
      year,
      excludeId,
    );

    if (existingId) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_ALREADY_EXISTS_FOR_MONTH,
        { month, year },
      );
    }
  }
}

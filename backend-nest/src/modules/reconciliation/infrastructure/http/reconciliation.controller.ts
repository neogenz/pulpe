import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { InjectPinoLogger } from 'nestjs-pino';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { ErrorResponseDto } from '@common/dto/response.dto';
import type { InfoLogger } from '@common/logger';
import { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import {
  ReconciliationContextResponseDto,
  ReconciliationStateResponseDto,
  UpdateReconciliationStateDto,
} from './dto/reconciliation-swagger.dto';

/**
 * Both routes answer constants: nothing from before Pulpe or from previous months
 * counts any more. Only iOS 1.14.2 built from v0.66.0 still calls them and
 * requires every key; delete once MIN_IOS_VERSION >= 1.14.3.
 */
@ApiTags('Reconciliation')
@ApiBearerAuth()
@Controller({ path: 'reconciliation', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class ReconciliationController {
  constructor(
    private readonly budgets: ReadBudgetMonthUseCase,
    @InjectPinoLogger(ReconciliationController.name)
    private readonly logger: InfoLogger,
  ) {}

  @Put('state')
  @ApiOperation({
    summary: 'Répond que la comparaison est terminée',
    description: 'Le corps est validé puis ignoré : rien n’est enregistré.',
  })
  @ApiResponse({
    status: 200,
    description: 'Comparaison toujours terminée',
    type: ReconciliationStateResponseDto,
  })
  updateState(
    @Body() dto: UpdateReconciliationStateDto,
    @User() user: AuthenticatedUser,
  ): ReconciliationStateResponseDto {
    if (dto.completed) {
      this.logger.info(
        { userId: user.id, operation: 'reconciliation.updateState' },
        'Reconciliation completed',
      );
    }
    // Always completed, or that build still asks about the gap before Pulpe.
    return {
      success: true,
      data: { startingAmount: 0, hasCompletedComparison: true },
    };
  }

  @Get(':budgetId')
  @ApiOperation({
    summary: 'Lit le contexte de la comparaison pour un budget',
  })
  @ApiResponse({
    status: 200,
    description: 'Contexte récupéré avec succès',
    type: ReconciliationContextResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget introuvable',
    type: ErrorResponseDto,
  })
  async getContext(
    @Param('budgetId', ParseUUIDPipe) budgetId: string,
    @User() user: AuthenticatedUser,
  ): Promise<ReconciliationContextResponseDto> {
    if (!(await this.budgets.budgetExists(budgetId, user))) {
      throw new BusinessException(
        ERROR_DEFINITIONS.RECONCILIATION_BUDGET_NOT_FOUND,
        { id: budgetId },
      );
    }
    return {
      success: true,
      data: {
        startingAmount: 0,
        hasCompletedComparison: true,
        priorCorrection: 0,
        priorItems: [],
      },
    };
  }
}

import {
  Body,
  Controller,
  Get,
  Inject,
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
import type {
  ReconciliationContextResponse,
  ReconciliationStateResponse,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { ErrorResponseDto } from '@common/dto/response.dto';
import {
  BUDGET_MONTH_READ_PORT,
  type BudgetMonthReadPort,
} from '@modules/budget/domain/ports/budget-month-read.port';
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
    @Inject(BUDGET_MONTH_READ_PORT)
    private readonly budgets: BudgetMonthReadPort,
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
    @Body() _dto: UpdateReconciliationStateDto,
  ): ReconciliationStateResponse {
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
  ): Promise<ReconciliationContextResponse> {
    if (!(await this.budgets.budgetExists(budgetId))) {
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

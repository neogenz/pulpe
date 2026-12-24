import {
  Controller,
  Post,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import { type BudgetLineSpreadResponse } from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import { mapBudgetLinesToApi } from '@common/utils/budget-line-api.mapper';
import { mapBudgetsToApi } from '@common/utils/budget-api.mapper';
import { SpreadTransactionFromTxnUseCase } from '@modules/transaction/application/spread-transaction-from-txn.use-case';
import {
  AllocationTransactionSpreadFromTxnCreateDto,
  AllocationTransactionSpreadResponseDto,
} from './dto/allocation-swagger.dto';

@ApiTags('Allocations')
@ApiBearerAuth()
@Controller({ path: 'transactions', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class AllocationTransactionController {
  constructor(
    private readonly spreadFromTxn: SpreadTransactionFromTxnUseCase,
  ) {}

  @Post(':id/spread')
  @ApiOperation({
    summary: 'Lisse une transaction libre existante sur plusieurs mois',
    description:
      "Redistribue le montant total d'un réel libre (non alloué) en N prévisions « Prévu » (one_off) de T/N (Σ = T) partageant un spread_group_id, une par mois choisi (mois courant inclus), puis SUPPRIME le réel source. Seul un réel libre non-revenu est éligible ; un réel alloué à une enveloppe dérive son lissage de sa ligne parente. Un mois cible sans budget ni template par défaut fait échouer toute l'opération.",
  })
  @ApiResponse({
    status: 201,
    description: 'Transaction libre lissée avec succès (source supprimée)',
    type: AllocationTransactionSpreadResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction source non trouvée',
    type: ErrorResponseDto,
  })
  @HttpCode(HttpStatus.CREATED)
  async spreadFromTransaction(
    @Param('id') id: string,
    @Body() spreadFromTxnDto: AllocationTransactionSpreadFromTxnCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetLineSpreadResponse> {
    const result = await this.spreadFromTxn.execute(id, spreadFromTxnDto, user);
    return {
      success: true,
      data: {
        spreadGroupId: result.spreadGroupId,
        lines: mapBudgetLinesToApi(result.lines),
        createdBudgets: mapBudgetsToApi(result.createdBudgets),
        skippedMonths: result.skippedMonths,
      },
    };
  }
}

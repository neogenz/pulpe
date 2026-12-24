import {
  Controller,
  Get,
  Post,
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
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import {
  type SpreadOccurrencesResponse,
  type TransactionListResponse,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import { mapSpreadOccurrencesToApi } from '@common/utils/budget-line-api.mapper';
import { mapTransactionsToApi } from '@common/utils/transaction-api.mapper';
import { FindBudgetLinesBySpreadGroupUseCase } from '@modules/budget-line/application/find-budget-lines-by-spread-group.use-case';
import { CheckTransactionsUseCase } from '@modules/budget-line/application/check-transactions.use-case';
import {
  AllocationSpreadOccurrencesResponseDto,
  AllocationTransactionListResponseDto,
} from './dto/allocation-swagger.dto';

@ApiTags('Allocations')
@ApiBearerAuth()
@Controller({ path: 'budget-lines', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class AllocationBudgetLineController {
  constructor(
    private readonly spreadOccurrences: FindBudgetLinesBySpreadGroupUseCase,
    private readonly checkTransactionsUseCase: CheckTransactionsUseCase,
  ) {}

  @Get('spread/:spreadGroupId')
  @ApiOperation({
    summary: "Liste les occurrences d'une dépense lissée sur tous ses mois",
  })
  @ApiResponse({
    status: 200,
    description: 'Occurrences de la dépense lissée récupérées avec succès',
    type: AllocationSpreadOccurrencesResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Aucune occurrence pour ce groupe de lissage',
    type: ErrorResponseDto,
  })
  async findSpreadOccurrences(
    @Param('spreadGroupId') spreadGroupId: string,
    @User() user: AuthenticatedUser,
  ): Promise<SpreadOccurrencesResponse> {
    const occurrences = await this.spreadOccurrences.execute(
      spreadGroupId,
      user,
    );
    return {
      success: true,
      data: mapSpreadOccurrencesToApi(occurrences),
    };
  }

  @Post(':id/check-transactions')
  @ApiOperation({
    summary: 'Check all unchecked transactions for a budget line',
  })
  @ApiResponse({
    status: 200,
    description: 'Transactions pointées avec succès',
    type: AllocationTransactionListResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Ligne budgétaire non trouvée',
    type: ErrorResponseDto,
  })
  @HttpCode(HttpStatus.OK)
  async checkTransactions(
    @Param('id') id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionListResponse> {
    const entities = await this.checkTransactionsUseCase.execute(id, user);
    return {
      success: true,
      data: mapTransactionsToApi(entities),
    };
  }
}

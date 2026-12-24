import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiUnauthorizedResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';
import {
  TRANSACTION_SEARCH_QUERY_MAX_LENGTH,
  TRANSACTION_SEARCH_QUERY_MIN_LENGTH,
  transactionSearchQuerySchema,
  type BudgetLineSpreadResponse,
  type TransactionSearchQuery,
  type TransactionResponse,
  type TransactionDeleteResponse,
  type TransactionPostponeResponse,
  type TransactionSearchResponse,
  type TransactionExistsResponse,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { mapBudgetsToApi } from '@common/utils/budget-api.mapper';
import { mapBudgetLinesToApi } from '@common/utils/budget-line-api.mapper';
import {
  TransactionCreateDto,
  TransactionUpdateDto,
  TransactionResponseDto,
  TransactionDeleteResponseDto,
  TransactionExistsResponseDto,
  TransactionPostponeResponseDto,
  TransactionSearchResponseDto,
  TransactionSpreadCreateDto,
  TransactionSpreadResponseDto,
} from './dto/transaction-swagger.dto';
import { ErrorResponseDto } from '@common/dto/response.dto';
import { FindTransactionUseCase } from '../../application/find-transaction.use-case';
import { CreateTransactionUseCase } from '../../application/create-transaction.use-case';
import { UpdateTransactionUseCase } from '../../application/update-transaction.use-case';
import { RemoveTransactionUseCase } from '../../application/remove-transaction.use-case';
import { ToggleTransactionCheckUseCase } from '../../application/toggle-transaction-check.use-case';
import { SearchTransactionsUseCase } from '../../application/search-transactions.use-case';
import { PostponeTransactionUseCase } from '../../application/postpone-transaction.use-case';
import { SpreadTransactionFromTxnUseCase } from '../../application/spread-transaction-from-txn.use-case';
import { HasTransactionsUseCase } from '../../application/has-transactions.use-case';
import { TransactionMapper } from '../mappers/transaction.mapper';

const SEARCH_QUERY_VALIDATION_REASON_BY_CODE: Partial<Record<string, string>> =
  {
    too_small: `Search query must be at least ${TRANSACTION_SEARCH_QUERY_MIN_LENGTH} characters`,
    too_big: `Search query must be at most ${TRANSACTION_SEARCH_QUERY_MAX_LENGTH} characters`,
  };

@ApiTags('Transactions')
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
export class TransactionController {
  // eslint-disable-next-line max-params
  constructor(
    private readonly findOneUseCase: FindTransactionUseCase,
    private readonly createUseCase: CreateTransactionUseCase,
    private readonly updateUseCase: UpdateTransactionUseCase,
    private readonly removeUseCase: RemoveTransactionUseCase,
    private readonly toggleCheckUseCase: ToggleTransactionCheckUseCase,
    private readonly searchUseCase: SearchTransactionsUseCase,
    private readonly postponeUseCase: PostponeTransactionUseCase,
    private readonly spreadUseCase: SpreadTransactionFromTxnUseCase,
    private readonly hasTransactionsUseCase: HasTransactionsUseCase,
    private readonly mapper: TransactionMapper,
  ) {}

  // Declared before `:id`, which would otherwise take "exists" for an id.
  @Get('exists')
  @ApiOperation({
    summary: 'Check if user has any transaction',
    description:
      'Lightweight endpoint that returns whether the authenticated user has recorded at least one transaction, in any budget.',
  })
  @ApiResponse({
    status: 200,
    description: 'Transaction existence check completed',
    type: TransactionExistsResponseDto,
  })
  async checkTransactionExists(
    @User() user: AuthenticatedUser,
  ): Promise<TransactionExistsResponse> {
    const hasTransaction = await this.hasTransactionsUseCase.execute(user);
    return { hasTransaction };
  }

  @Get('search')
  @ApiOperation({
    summary: 'Recherche globale dans les éléments budgétaires',
    description:
      'Recherche les transactions et prévisions par texte, années et tags',
  })
  @ApiQuery({
    name: 'q',
    description: `Terme de recherche (${TRANSACTION_SEARCH_QUERY_MIN_LENGTH} à ${TRANSACTION_SEARCH_QUERY_MAX_LENGTH} caractères)`,
    required: false,
    example: 'Restaurant',
  })
  @ApiQuery({
    name: 'years',
    description: 'Filtrer par années (optionnel)',
    required: false,
    isArray: true,
    type: Number,
    example: [2024, 2025],
  })
  @ApiQuery({
    name: 'tagIds',
    description: 'Filtrer par identifiants de tags (optionnel)',
    required: false,
    isArray: true,
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Résultats de recherche',
    type: TransactionSearchResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Filtres de recherche invalides',
    type: ErrorResponseDto,
  })
  async search(
    @Query('q') queryParam: unknown,
    @Query('years') yearsParam: string | string[] | undefined,
    @Query('tagIds') tagIdsParam: unknown,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionSearchResponse> {
    const filters = this.parseSearchFilters(
      queryParam,
      yearsParam,
      tagIdsParam,
    );
    const results = await this.searchUseCase.execute(filters, user);
    // The account is for the MCP search: the HTTP contract does not carry it.
    return {
      success: true,
      data: results.map(({ accountId: _accountId, ...result }) => result),
    };
  }

  @Post()
  @ApiOperation({ summary: 'Crée une nouvelle transaction' })
  @ApiResponse({
    status: 201,
    description: 'Transaction créée avec succès',
    type: TransactionResponseDto,
  })
  async create(
    @Body() createTransactionDto: TransactionCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionResponse> {
    const entity = await this.createUseCase.execute(createTransactionDto, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Récupère une transaction spécifique par son ID' })
  @ApiResponse({
    status: 200,
    description: 'Transaction récupérée avec succès',
    type: TransactionResponseDto,
  })
  async findOne(
    @Param('id') id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionResponse> {
    const entity = await this.findOneUseCase.execute(id, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Met à jour partiellement une transaction existante',
  })
  @ApiResponse({
    status: 200,
    description: 'Transaction mise à jour avec succès',
    type: TransactionResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction not found',
    type: ErrorResponseDto,
  })
  async update(
    @Param('id') id: string,
    @Body() updateTransactionDto: TransactionUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionResponse> {
    const entity = await this.updateUseCase.execute(
      id,
      updateTransactionDto,
      user,
    );
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Supprime une transaction existante' })
  @ApiResponse({
    status: 200,
    description: 'Transaction supprimée avec succès',
    type: TransactionDeleteResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction not found',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id') id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionDeleteResponse> {
    await this.removeUseCase.execute(id, user);
    return { success: true, message: 'Transaction deleted successfully' };
  }

  @Post(':id/toggle-check')
  @ApiOperation({
    summary: 'Bascule le statut checked_at de la transaction',
    description:
      'Si checked_at est null, le définit à la date/heure actuelle. Sinon, le remet à null.',
  })
  @ApiResponse({
    status: 201,
    description: 'Statut de la transaction basculé avec succès',
    type: TransactionResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction not found',
    type: ErrorResponseDto,
  })
  async toggleCheck(
    @Param('id') id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionResponse> {
    const entity = await this.toggleCheckUseCase.execute(id, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Post(':id/spread')
  @ApiOperation({
    summary: 'Lisse une transaction libre existante sur plusieurs mois',
    description:
      "Redistribue le montant total d'un réel libre (non alloué) en N prévisions « Prévu » (one_off) de T/N (Σ = T) partageant un spread_group_id, une par mois choisi (mois courant inclus), puis SUPPRIME le réel source. Seul un réel libre non-revenu est éligible ; un réel alloué à une enveloppe dérive son lissage de sa ligne parente. Un mois cible sans budget ni template par défaut fait échouer toute l'opération.",
  })
  @ApiResponse({
    status: 201,
    description: 'Transaction libre lissée avec succès (source supprimée)',
    type: TransactionSpreadResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction source non trouvée',
    type: ErrorResponseDto,
  })
  async spread(
    @Param('id') id: string,
    @Body() spreadDto: TransactionSpreadCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetLineSpreadResponse> {
    const result = await this.spreadUseCase.execute(id, spreadDto, user);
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

  @Post(':id/postpone')
  @ApiOperation({
    summary: 'Reporte une transaction libre non pointée au mois suivant',
    description:
      "Déplace une transaction libre (budget_line_id null) non pointée vers le budget du mois suivant et décale sa date d'opération de +1 mois (clamp fin de mois).",
  })
  @ApiResponse({
    status: 201,
    description: 'Transaction reportée au mois suivant avec succès',
    type: TransactionPostponeResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Transaction not found',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Transaction déjà pointée, allouée à une enveloppe, ou budget du mois suivant inexistant',
    type: ErrorResponseDto,
  })
  async postpone(
    @Param('id') id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TransactionPostponeResponse> {
    const { entity, sourceBudgetId, targetBudgetId } =
      await this.postponeUseCase.execute(id, user);
    return {
      success: true,
      data: { ...this.mapper.toApi(entity), sourceBudgetId, targetBudgetId },
    };
  }

  private parseYearsParam(yearsParam: string | string[] | undefined): number[] {
    if (!yearsParam) return [];
    const arr = Array.isArray(yearsParam) ? yearsParam : [yearsParam];
    const maxYear = new Date().getFullYear() + 100;
    return arr
      .map((y) => parseInt(y, 10))
      .filter((y) => !isNaN(y) && y >= 1900 && y <= maxYear);
  }

  private parseSearchFilters(
    queryParam: unknown,
    yearsParam: string | string[] | undefined,
    tagIdsParam: unknown,
  ): TransactionSearchQuery {
    if (queryParam !== undefined && typeof queryParam !== 'string') {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_VALIDATION_FAILED,
        { reason: 'Search query must be a string' },
      );
    }

    const parsed = transactionSearchQuerySchema.safeParse({
      q: queryParam,
      years: this.parseYearsParam(yearsParam),
      tagIds: this.parseTagIdsParam(tagIdsParam),
    });

    if (parsed.success) {
      return parsed.data;
    }

    const issue = parsed.error.issues[0];
    let reason = 'Search filters are invalid';
    if (issue?.path[0] === 'q') {
      reason =
        SEARCH_QUERY_VALIDATION_REASON_BY_CODE[issue.code] ??
        'Search query or at least one tag is required';
    } else if (issue?.path[0] === 'tagIds') {
      reason = 'Tag ids must be valid UUIDs';
    }

    throw new BusinessException(
      ERROR_DEFINITIONS.TRANSACTION_VALIDATION_FAILED,
      { reason },
    );
  }

  private parseTagIdsParam(tagIdsParam: unknown): unknown[] | undefined {
    if (tagIdsParam === undefined) return undefined;
    return Array.isArray(tagIdsParam) ? tagIdsParam : [tagIdsParam];
  }
}

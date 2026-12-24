import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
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
  ApiCreatedResponse,
} from '@nestjs/swagger';
import {
  type BudgetListResponse,
  type BudgetExportResponse,
  type ListBudgetsQuery,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { DeleteResponseDto, ErrorResponseDto } from '@common/dto/response.dto';
import {
  BudgetCreateDto,
  BudgetGenerateDto,
  BudgetGenerateResponseDto,
  BudgetResponseDto,
  BudgetDeleteQueryDto,
  BudgetDeletionImpactResponseDto,
  BudgetDetailsResponseDto,
  EarlierSeparatedMovementsResponseDto,
  ListBudgetsQueryDto,
  BudgetSparseListResponseDto,
} from './dto/budget-swagger.dto';
import { HasBudgetsUseCase } from '../../application/has-budgets.use-case';
import { FindAllBudgetsUseCase } from '../../application/find-all-budgets.use-case';
import { FindAllSparseBudgetsUseCase } from '../../application/find-all-sparse-budgets.use-case';
import { FindBudgetUseCase } from '../../application/find-budget.use-case';
import { FindBudgetWithDetailsUseCase } from '../../application/find-budget-with-details.use-case';
import { CreateBudgetUseCase } from '../../application/create-budget.use-case';
import { RemoveBudgetUseCase } from '../../application/remove-budget.use-case';
import { GetBudgetDeletionImpactUseCase } from '../../application/get-budget-deletion-impact.use-case';
import { GenerateBudgetsUseCase } from '../../application/generate-budgets.use-case';
import { ExportAllBudgetsUseCase } from '../../application/export-all-budgets.use-case';
import { ListEarlierSeparatedMovementsUseCase } from '../../application/list-earlier-separated-movements.use-case';
import {
  toBudgetDetailsResponse,
  toExportResponse,
  toSparseApi,
} from '../mappers/budget.mapper';

@ApiTags('Budgets')
@ApiBearerAuth()
@Controller({ path: 'budgets', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class BudgetController {
  // eslint-disable-next-line max-params
  constructor(
    private readonly hasBudgetsUseCase: HasBudgetsUseCase,
    private readonly findAllBudgetsUseCase: FindAllBudgetsUseCase,
    private readonly findAllSparseBudgetsUseCase: FindAllSparseBudgetsUseCase,
    private readonly findBudgetUseCase: FindBudgetUseCase,
    private readonly findBudgetWithDetailsUseCase: FindBudgetWithDetailsUseCase,
    private readonly createBudgetUseCase: CreateBudgetUseCase,
    private readonly removeBudgetUseCase: RemoveBudgetUseCase,
    private readonly getBudgetDeletionImpactUseCase: GetBudgetDeletionImpactUseCase,
    private readonly generateBudgetsUseCase: GenerateBudgetsUseCase,
    private readonly exportAllBudgetsUseCase: ExportAllBudgetsUseCase,
    private readonly listEarlierSeparatedMovementsUseCase: ListEarlierSeparatedMovementsUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List user budgets with optional sparse fieldsets',
    description:
      'Retrieves all budgets, or a filtered sparse fieldset. The limit, offset, and year parameters require fields.',
  })
  @ApiQuery({
    name: 'fields',
    required: false,
    description:
      'Comma-separated fields to return: month,year,totalExpenses,totalSavings,totalIncome,remaining,rollover. Required when using limit, offset, or year.',
    example: 'month,year,totalExpenses',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description:
      'Maximum number of sparse budgets to return (1-36); requires fields',
    example: 3,
    type: Number,
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Zero-based sparse offset; requires fields and limit',
    example: 36,
    type: Number,
  })
  @ApiQuery({
    name: 'year',
    required: false,
    description: 'Filter sparse budgets by year; requires fields',
    example: 2026,
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Budget list retrieved successfully',
    type: BudgetSparseListResponseDto,
  })
  async findAll(
    @Query() query: ListBudgetsQueryDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetListResponse | BudgetSparseListResponseDto> {
    const { fields: fieldList, ...filter } = query as ListBudgetsQuery;
    if (!fieldList) {
      const budgets = await this.findAllBudgetsUseCase.execute(user);
      return { success: true, data: budgets };
    }

    const fields = fieldList.split(',').map((field) => field.trim());
    const months = await this.findAllSparseBudgetsUseCase.execute(
      user,
      fields,
      filter,
    );
    return {
      success: true,
      data: months.map((month) => toSparseApi(month, fields)),
    };
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new budget',
    description:
      "Creates a new budget from an existing template using atomic transaction logic. Implements RG-006: Règle d'Instanciation Atomique (Template → Budget).",
  })
  @ApiCreatedResponse({
    description: 'Budget created successfully',
    type: BudgetResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  async create(
    @Body() createBudgetDto: BudgetCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetResponseDto> {
    const entity = await this.createBudgetUseCase.execute(
      createBudgetDto,
      user,
    );
    return { success: true, data: entity };
  }

  @Post('generate')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Generate consecutive monthly budgets from template',
  })
  @ApiCreatedResponse({
    description: 'Budgets generated successfully',
    type: BudgetGenerateResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  async generate(
    @Body() dto: BudgetGenerateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetGenerateResponseDto> {
    const result = await this.generateBudgetsUseCase.execute(dto, user);
    return {
      success: true,
      data: result,
    };
  }

  @Get('export')
  @ApiOperation({
    summary: 'Export all budgets with full details',
    description:
      'Exports all budgets for the authenticated user with transactions, budget lines, and calculated values (rollover, remaining) as JSON',
  })
  @ApiResponse({
    status: 200,
    description: 'Export data retrieved successfully',
  })
  async exportAll(
    @User() user: AuthenticatedUser,
  ): Promise<BudgetExportResponse> {
    const composites = await this.exportAllBudgetsUseCase.execute(user);
    return toExportResponse(composites);
  }

  @Get('exists')
  @ApiOperation({
    summary: 'Check if user has any budgets',
    description:
      'Lightweight endpoint that returns whether the authenticated user has at least one budget. Optimized for guard checks.',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget existence check completed',
    schema: {
      type: 'object',
      properties: {
        hasBudget: { type: 'boolean' },
      },
    },
  })
  async checkBudgetExists(
    @User() user: AuthenticatedUser,
  ): Promise<{ hasBudget: boolean }> {
    const hasBudget = await this.hasBudgetsUseCase.execute(user);
    return { hasBudget };
  }

  // No current app calls it: delete once MIN_IOS_VERSION is above 1.0.0.
  @Get(':id')
  @ApiOperation({
    summary: 'Get budget by ID',
    description: 'Retrieves a specific budget by its unique identifier',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget retrieved successfully',
    type: BudgetResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetResponseDto> {
    const entity = await this.findBudgetUseCase.execute(id, user);
    return { success: true, data: entity };
  }

  @Get(':id/details')
  @ApiOperation({
    summary: 'Get budget with all related data',
    description:
      'Retrieves a budget with its associated transactions and budget lines. This endpoint aggregates all related data in a single response for better performance.',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget with details retrieved successfully',
    type: BudgetDetailsResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  async findOneWithDetails(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetDetailsResponseDto> {
    const composite = await this.findBudgetWithDetailsUseCase.execute(id, user);
    return toBudgetDetailsResponse(composite);
  }

  @Get(':id/earlier-separated-movements')
  @ApiOperation({
    summary: 'List what is left to point on separated accounts before a month',
    description:
      'For the comparison of this budget: per earlier month, newest first, the unchecked movements of each separated account, and its prévisions unchecked or holding an unchecked movement with all their movements. Not cached.',
  })
  @ApiResponse({
    status: 200,
    description: 'Earlier separated movements retrieved successfully',
    type: EarlierSeparatedMovementsResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  async listEarlierSeparatedMovements(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<EarlierSeparatedMovementsResponseDto> {
    const months = await this.listEarlierSeparatedMovementsUseCase.execute(
      id,
      user,
    );
    return { success: true, data: months };
  }

  @Get(':id/deletion-impact')
  @ApiOperation({
    summary: 'Preview what deleting a future month removes',
    description:
      'Read-only. Counts the forecasts and movements of the month and the ones linked to other months (spread, savings goal, savings withdrawal). Only a month after the live pay-day-aware period can be deleted.',
  })
  @ApiResponse({
    status: 200,
    description: 'Deletion impact retrieved successfully',
    type: BudgetDeletionImpactResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Budget is the current or a past month (ERR_BUDGET_NOT_DELETABLE)',
    type: ErrorResponseDto,
  })
  async deletionImpact(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetDeletionImpactResponseDto> {
    return {
      success: true,
      data: await this.getBudgetDeletionImpactUseCase.execute(id, user),
    };
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete existing budget',
    description:
      'Permanently deletes a future month and its forecasts, movements and tags. The current and past months are refused. A month linked to other months or to a savings goal is refused unless confirmLinks=true.',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget deleted successfully',
    type: DeleteResponseDto,
  })
  @ApiQuery({
    name: 'confirmLinks',
    required: false,
    description:
      'Must be "true" to delete a month linked to other months or to a savings goal (ERR_BUDGET_DELETION_LINKS_UNCONFIRMED otherwise)',
    enum: ['true', 'false'],
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'Not a future month (ERR_BUDGET_NOT_DELETABLE) or links not confirmed (ERR_BUDGET_DELETION_LINKS_UNCONFIRMED)',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: BudgetDeleteQueryDto,
    @User() user: AuthenticatedUser,
  ): Promise<DeleteResponseDto> {
    await this.removeBudgetUseCase.execute(
      id,
      user,
      query.confirmLinks === 'true',
    );
    return { success: true, message: 'Budget deleted successfully' };
  }
}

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
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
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
  type BudgetResponse,
  type BudgetDeleteResponse,
  type BudgetDeletionImpactResponse,
  type BudgetDetailsResponse,
  type BudgetGenerateResponse,
  type BudgetSparseListResponse,
  type BudgetExportResponse,
  type EarlierSeparatedMovementsResponse,
  type ListBudgetsQuery,
} from 'pulpe-shared';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import { ErrorResponseDto } from '@common/dto/response.dto';
import {
  BudgetCreateDto,
  BudgetUpdateDto,
  BudgetGenerateDto,
  BudgetGenerateResponseDto,
  BudgetResponseDto,
  BudgetDeleteResponseDto,
  BudgetDeleteQueryDto,
  BudgetDeletionImpactResponseDto,
  BudgetDetailsResponseDto,
  EarlierSeparatedMovementsResponseDto,
  ListBudgetsQueryDto,
  BudgetSparseListResponseDto,
} from './dto/budget-swagger.dto';
import { HasBudgetsUseCase } from '../../application/has-budgets.use-case';
import { FindAllBudgetsUseCase } from '../../application/find-all-budgets.use-case';
import { FindBudgetUseCase } from '../../application/find-budget.use-case';
import { FindBudgetWithDetailsUseCase } from '../../application/find-budget-with-details.use-case';
import { CreateBudgetUseCase } from '../../application/create-budget.use-case';
import { UpdateBudgetUseCase } from '../../application/update-budget.use-case';
import { RemoveBudgetUseCase } from '../../application/remove-budget.use-case';
import { GetBudgetDeletionImpactUseCase } from '../../application/get-budget-deletion-impact.use-case';
import { GenerateBudgetsUseCase } from '../../application/generate-budgets.use-case';
import { ExportAllBudgetsUseCase } from '../../application/export-all-budgets.use-case';
import { ListEarlierSeparatedMovementsUseCase } from '../../application/list-earlier-separated-movements.use-case';
import { BudgetMapper } from '../mappers/budget.mapper';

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
    private readonly findBudgetUseCase: FindBudgetUseCase,
    private readonly findBudgetWithDetailsUseCase: FindBudgetWithDetailsUseCase,
    private readonly createBudgetUseCase: CreateBudgetUseCase,
    private readonly updateBudgetUseCase: UpdateBudgetUseCase,
    private readonly removeBudgetUseCase: RemoveBudgetUseCase,
    private readonly getBudgetDeletionImpactUseCase: GetBudgetDeletionImpactUseCase,
    private readonly generateBudgetsUseCase: GenerateBudgetsUseCase,
    private readonly exportAllBudgetsUseCase: ExportAllBudgetsUseCase,
    private readonly listEarlierSeparatedMovementsUseCase: ListEarlierSeparatedMovementsUseCase,
    private readonly mapper: BudgetMapper,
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
  ): Promise<BudgetListResponse | BudgetSparseListResponse> {
    const result = await this.findAllBudgetsUseCase.execute(
      user,
      query as ListBudgetsQuery,
    );

    if (result.kind === 'sparse') {
      return {
        success: true as const,
        data: this.mapper.toSparseApiList(result.items),
      };
    }

    return {
      success: true as const,
      data: this.mapper.toApiList(result.budgets),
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
  ): Promise<BudgetResponse> {
    const entity = await this.createBudgetUseCase.execute(
      createBudgetDto,
      user,
    );
    return { success: true, data: this.mapper.toApi(entity) };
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
  ): Promise<BudgetGenerateResponse> {
    const result = await this.generateBudgetsUseCase.execute(dto, user);
    return {
      success: true,
      data: {
        budgets: this.mapper.toApiList(result.budgets),
        skippedMonths: result.skippedMonths,
      },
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
    return this.mapper.toExportResponse(composites);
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

  @Get(':id')
  @ApiOperation({
    summary: 'Get budget by ID',
    description: 'Retrieves a specific budget by its unique identifier',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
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
  ): Promise<BudgetResponse> {
    const entity = await this.findBudgetUseCase.execute(id, user);
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Get(':id/details')
  @ApiOperation({
    summary: 'Get budget with all related data',
    description:
      'Retrieves a budget with its associated transactions and budget lines. This endpoint aggregates all related data in a single response for better performance.',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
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
  ): Promise<BudgetDetailsResponse> {
    const composite = await this.findBudgetWithDetailsUseCase.execute(id, user);
    return this.mapper.toBudgetDetailsResponse(composite);
  }

  @Get(':id/earlier-separated-movements')
  @ApiOperation({
    summary: 'List what is left to point on separated accounts before a month',
    description:
      'For the comparison of this budget: per earlier month, newest first, the unchecked movements of each separated account, and its prévisions unchecked or holding an unchecked movement with all their movements. Not cached.',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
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
  ): Promise<EarlierSeparatedMovementsResponse> {
    const months = await this.listEarlierSeparatedMovementsUseCase.execute(
      id,
      user,
    );
    return this.mapper.toEarlierSeparatedMovementsResponse(months);
  }

  @Get(':id/deletion-impact')
  @ApiOperation({
    summary: 'Preview what deleting a future month removes',
    description:
      'Read-only. Counts the forecasts and movements of the month and the ones linked to other months (spread, savings goal, savings withdrawal). Only a month after the live pay-day-aware period can be deleted.',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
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
  ): Promise<BudgetDeletionImpactResponse> {
    return {
      success: true,
      data: await this.getBudgetDeletionImpactUseCase.execute(id, user),
    };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update existing budget',
    description: 'Partially updates an existing budget with new information',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget updated successfully',
    type: BudgetResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget not found',
    type: ErrorResponseDto,
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateBudgetDto: BudgetUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetResponse> {
    const entity = await this.updateBudgetUseCase.execute(
      id,
      updateBudgetDto,
      user,
    );
    return { success: true, data: this.mapper.toApi(entity) };
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete existing budget',
    description:
      'Permanently deletes a future month and its forecasts, movements and tags. The current and past months are refused. A month linked to other months or to a savings goal is refused unless confirmLinks=true.',
  })
  @ApiParam({
    name: 'id',
    description: 'Unique budget identifier',
    example: '123e4567-e89b-12d3-a456-426614174000',
    type: 'string',
    format: 'uuid',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget deleted successfully',
    type: BudgetDeleteResponseDto,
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
  ): Promise<BudgetDeleteResponse> {
    await this.removeBudgetUseCase.execute(
      id,
      user,
      query.confirmLinks === 'true',
    );
    return { success: true, message: 'Budget deleted successfully' };
  }
}

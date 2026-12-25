import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiInternalServerErrorResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { AuthGuard } from '@common/guards/auth.guard';
import {
  User,
  type AuthenticatedUser,
} from '@common/decorators/user.decorator';
import {
  BudgetTemplateCreateDto,
  BudgetTemplateCreateFromOnboardingDto,
  BudgetTemplateUpdateDto,
  BudgetTemplateListResponseDto,
  BudgetTemplateResponseDto,
  BudgetTemplateCreateResponseDto,
  TemplateLineCreateDto,
  TemplateLineUpdateDto,
  TemplateLinesResponseDto,
  TemplateLineResponseDto,
  TemplateLinesBulkOperationsDto,
  TemplateLinesBulkOperationsResponseDto,
  TemplateUsageResponseDto,
} from './dto/budget-template-swagger.dto';
import { DeleteResponseDto, ErrorResponseDto } from '@common/dto/response.dto';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { TemplateLinesBulkOperations } from 'pulpe-shared';
import { FindAllTemplatesUseCase } from '../../application/find-all-templates.use-case';
import { FindTemplateUseCase } from '../../application/find-template.use-case';
import { CreateTemplateUseCase } from '../../application/create-template.use-case';
import { CreateTemplateFromOnboardingUseCase } from '../../application/create-template-from-onboarding.use-case';
import { UpdateTemplateUseCase } from '../../application/update-template.use-case';
import { RemoveTemplateUseCase } from '../../application/remove-template.use-case';
import { CheckTemplateUsageUseCase } from '../../application/check-template-usage.use-case';
import { FindTemplateLinesUseCase } from '../../application/find-template-lines.use-case';
import { FindTemplateLineUseCase } from '../../application/find-template-line.use-case';
import { BulkTemplateLineOperationsUseCase } from '../../application/bulk-template-line-operations.use-case';

/** The base of a request on one line: the months made from the template stay as they are. */
const TEMPLATE_ONLY: TemplateLinesBulkOperations = {
  create: [],
  update: [],
  delete: [],
  propagateToBudgets: false,
};

@ApiTags('Budget Templates')
@ApiBearerAuth()
@Controller({ path: 'budget-templates', version: '1' })
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({
  description: 'Authentication required',
  type: ErrorResponseDto,
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
  type: ErrorResponseDto,
})
export class BudgetTemplateController {
  // eslint-disable-next-line max-params
  constructor(
    private readonly findAllTemplatesUseCase: FindAllTemplatesUseCase,
    private readonly findTemplateUseCase: FindTemplateUseCase,
    private readonly createTemplateUseCase: CreateTemplateUseCase,
    private readonly createTemplateFromOnboardingUseCase: CreateTemplateFromOnboardingUseCase,
    private readonly updateTemplateUseCase: UpdateTemplateUseCase,
    private readonly removeTemplateUseCase: RemoveTemplateUseCase,
    private readonly checkTemplateUsageUseCase: CheckTemplateUsageUseCase,
    private readonly findTemplateLinesUseCase: FindTemplateLinesUseCase,
    private readonly findTemplateLineUseCase: FindTemplateLineUseCase,
    private readonly bulkTemplateLineOperationsUseCase: BulkTemplateLineOperationsUseCase,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List all budget templates',
    description: "Retrieves the authenticated user's budget templates",
  })
  @ApiResponse({
    status: 200,
    description: 'Budget templates list retrieved successfully',
    type: BudgetTemplateListResponseDto,
  })
  async findAll(
    @User() user: AuthenticatedUser,
  ): Promise<BudgetTemplateListResponseDto> {
    const templates = await this.findAllTemplatesUseCase.execute(user);
    return { success: true, data: templates };
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new budget template',
    description: 'Creates a new budget template for the authenticated user',
  })
  @ApiCreatedResponse({
    description: 'Budget template created successfully',
    type: BudgetTemplateCreateResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  async create(
    @Body() createTemplateDto: BudgetTemplateCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetTemplateCreateResponseDto> {
    const composite = await this.createTemplateUseCase.execute(
      createTemplateDto,
      user,
    );
    return { success: true, data: composite };
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('from-onboarding')
  @ApiOperation({
    summary: 'Create budget template from onboarding data',
    description:
      'Creates a new budget template based on user onboarding data including income and fixed expenses',
  })
  @ApiCreatedResponse({
    description: 'Budget template created successfully from onboarding data',
    type: BudgetTemplateCreateResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid onboarding data',
    type: ErrorResponseDto,
  })
  async createFromOnboarding(
    @Body() onboardingData: BudgetTemplateCreateFromOnboardingDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetTemplateCreateResponseDto> {
    const composite = await this.createTemplateFromOnboardingUseCase.execute(
      onboardingData,
      user,
    );
    return { success: true, data: composite };
  }

  @Get(':id/usage')
  @ApiOperation({
    summary: 'Check template usage in budgets',
    description:
      'Checks if a budget template is being used in any monthly budgets and returns the list',
  })
  @ApiResponse({
    status: 200,
    description: 'Template usage information retrieved successfully',
    type: TemplateUsageResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async checkUsage(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateUsageResponseDto> {
    const usage = await this.checkTemplateUsageUseCase.execute(id, user);
    return { success: true, data: usage };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get budget template by ID',
    description:
      'Retrieves a specific budget template by its unique identifier',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget template retrieved successfully',
    type: BudgetTemplateResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetTemplateResponseDto> {
    const template = await this.findTemplateUseCase.execute(id, user);
    return { success: true, data: template };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update existing budget template',
    description: 'Updates an existing budget template with new information',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget template updated successfully',
    type: BudgetTemplateResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTemplateDto: BudgetTemplateUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<BudgetTemplateResponseDto> {
    const template = await this.updateTemplateUseCase.execute(
      id,
      updateTemplateDto,
      user,
    );
    return { success: true, data: template };
  }

  @Get(':id/lines')
  @ApiOperation({
    summary: 'Get template lines',
    description:
      "Retrieves a budget template's lines. `data` holds the budget side only; the lines of accounts separated from the budget are in `separatedAccounts`, one entry per account sorted by name",
  })
  @ApiResponse({
    status: 200,
    description: 'Template lines retrieved successfully',
    type: TemplateLinesResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async findTemplateLines(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateLinesResponseDto> {
    const { lines, separatedAccounts } =
      await this.findTemplateLinesUseCase.execute(id, user);
    return { success: true, data: lines, separatedAccounts };
  }

  @Post(':id/lines/bulk-operations')
  @ApiOperation({
    summary: 'Bulk operations on template lines',
    description:
      'Performs bulk operations (create, update, delete) on template lines for a specific budget template',
  })
  @ApiResponse({
    status: 201,
    description: 'Bulk operations completed successfully',
    type: TemplateLinesBulkOperationsResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async bulkOperationsTemplateLines(
    @Param('id', ParseUUIDPipe) templateId: string,
    @Body() bulkOperationsDto: TemplateLinesBulkOperationsDto,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateLinesBulkOperationsResponseDto> {
    const result = await this.bulkTemplateLineOperationsUseCase.execute(
      templateId,
      bulkOperationsDto,
      user,
    );
    return {
      success: true,
      data: {
        created: result.createdLines,
        updated: result.updatedLines,
        deleted: result.deletedIds,
        propagation: result.propagation,
      },
    };
  }

  @Post(':id/lines')
  @ApiOperation({
    summary: 'Create a new template line',
    description: 'Creates a new template line for a specific budget template',
  })
  @ApiCreatedResponse({
    description: 'Template line created successfully',
    type: TemplateLineResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async createTemplateLine(
    @Param('id', ParseUUIDPipe) templateId: string,
    @Body() createLineDto: TemplateLineCreateDto,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateLineResponseDto> {
    const {
      createdLines: [line],
    } = await this.bulkTemplateLineOperationsUseCase.execute(
      templateId,
      { ...TEMPLATE_ONLY, create: [createLineDto] },
      user,
    );
    if (!line) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TEMPLATE_LINE_FETCH_FAILED,
        undefined,
        { operation: 'createTemplateLine', entityId: templateId },
      );
    }
    return { success: true, data: line };
  }

  @Get(':templateId/lines/:lineId')
  @ApiOperation({
    summary: 'Get template line by ID',
    description: 'Retrieves a specific template line by its unique identifier',
  })
  @ApiResponse({
    status: 200,
    description: 'Template line retrieved successfully',
    type: TemplateLineResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Template line not found',
    type: ErrorResponseDto,
  })
  async findTemplateLine(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateLineResponseDto> {
    const line = await this.findTemplateLineUseCase.execute(lineId, user);
    return { success: true, data: line };
  }

  @Patch(':templateId/lines/:lineId')
  @ApiOperation({
    summary: 'Update template line',
    description: 'Updates an existing template line with new information',
  })
  @ApiResponse({
    status: 200,
    description: 'Template line updated successfully',
    type: TemplateLineResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid input data',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Template line not found',
    type: ErrorResponseDto,
  })
  async updateTemplateLine(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body() updateLineDto: TemplateLineUpdateDto,
    @User() user: AuthenticatedUser,
  ): Promise<TemplateLineResponseDto> {
    // The line's own template is used: the one in the URL is not checked.
    const stored = await this.findTemplateLineUseCase.execute(lineId, user);
    if (Object.keys(updateLineDto).length === 0) {
      return { success: true, data: stored };
    }
    const {
      updatedLines: [line],
    } = await this.bulkTemplateLineOperationsUseCase.execute(
      stored.templateId,
      { ...TEMPLATE_ONLY, update: [{ ...updateLineDto, id: lineId }] },
      user,
    );
    if (!line) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND,
        { id: lineId },
        { operation: 'updateTemplateLine', entityId: lineId },
      );
    }
    return { success: true, data: line };
  }

  @Delete(':templateId/lines/:lineId')
  @ApiOperation({
    summary: 'Delete template line',
    description: 'Permanently deletes a template line',
  })
  @ApiResponse({
    status: 200,
    description: 'Template line deleted successfully',
    type: DeleteResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Template line not found',
    type: ErrorResponseDto,
  })
  async deleteTemplateLine(
    @Param('templateId', ParseUUIDPipe) templateId: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @User() user: AuthenticatedUser,
  ): Promise<DeleteResponseDto> {
    const { templateId: ownTemplateId } =
      await this.findTemplateLineUseCase.execute(lineId, user);
    await this.bulkTemplateLineOperationsUseCase.execute(
      ownTemplateId,
      { ...TEMPLATE_ONLY, delete: [lineId] },
      user,
    );
    return { success: true, message: 'Template line deleted successfully' };
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete existing budget template',
    description:
      'Permanently deletes a budget template and all associated data. Will fail if template is used in any budgets.',
  })
  @ApiResponse({
    status: 200,
    description: 'Budget template deleted successfully',
    type: DeleteResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Template is being used in one or more budgets',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'Budget template not found',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @User() user: AuthenticatedUser,
  ): Promise<DeleteResponseDto> {
    return this.removeTemplateUseCase.execute(id, user);
  }
}

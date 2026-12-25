import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { BulkTemplateLineOperationsResult } from '../../domain/budget-template.entity';
import { BudgetTemplateController } from './budget-template.controller';

const user = createMockAuthenticatedUser();
const LINE_ID = 'line-1';
const OWN_TEMPLATE_ID = 'template-of-the-line';
const line = { id: LINE_ID, templateId: OWN_TEMPLATE_ID, name: 'Loyer' };

const nothing: Omit<BulkTemplateLineOperationsResult, 'propagation'> = {
  createdLines: [],
  updatedLines: [],
  deletedIds: [],
};

describe('BudgetTemplateController, one template line', () => {
  let findTemplateLineUseCase: { execute: ReturnType<typeof mock> };
  let bulkTemplateLineOperationsUseCase: { execute: ReturnType<typeof mock> };
  let controller: BudgetTemplateController;

  beforeEach(() => {
    findTemplateLineUseCase = { execute: mock().mockResolvedValue(line) };
    bulkTemplateLineOperationsUseCase = {
      execute: mock().mockResolvedValue({
        ...nothing,
        createdLines: [line],
        updatedLines: [line],
      }),
    };
    controller = Object.assign(
      Object.create(BudgetTemplateController.prototype),
      { findTemplateLineUseCase, bulkTemplateLineOperationsUseCase },
    ) as BudgetTemplateController;
  });

  it('creates the line in the template only', async () => {
    const dto = {
      name: 'Loyer',
      amount: 1200,
      kind: 'expense' as const,
      recurrence: 'fixed' as const,
      description: '',
    };

    await expect(
      controller.createTemplateLine('template-1', dto, user),
    ).resolves.toEqual({ success: true, data: line } as never);
    expect(bulkTemplateLineOperationsUseCase.execute).toHaveBeenCalledWith(
      'template-1',
      { create: [dto], update: [], delete: [], propagateToBudgets: false },
      user,
    );
  });

  it('updates and deletes the line in its own template, whatever the URL says', async () => {
    await expect(
      controller.updateTemplateLine(
        'another-template',
        LINE_ID,
        { amount: 80 },
        user,
      ),
    ).resolves.toEqual({ success: true, data: line } as never);
    await expect(
      controller.deleteTemplateLine('another-template', LINE_ID, user),
    ).resolves.toEqual({
      success: true,
      message: 'Template line deleted successfully',
    });

    expect(bulkTemplateLineOperationsUseCase.execute.mock.calls).toEqual([
      [
        OWN_TEMPLATE_ID,
        {
          create: [],
          update: [{ id: LINE_ID, amount: 80 }],
          delete: [],
          propagateToBudgets: false,
        },
        user,
      ],
      [
        OWN_TEMPLATE_ID,
        {
          create: [],
          update: [],
          delete: [LINE_ID],
          propagateToBudgets: false,
        },
        user,
      ],
    ]);
  });

  it('answers an empty patch with the stored line and writes nothing', async () => {
    await expect(
      controller.updateTemplateLine('template-1', LINE_ID, {}, user),
    ).resolves.toEqual({ success: true, data: line } as never);
    expect(bulkTemplateLineOperationsUseCase.execute).not.toHaveBeenCalled();
  });

  it('refuses an unknown line before any write', async () => {
    findTemplateLineUseCase.execute.mockRejectedValue(
      new BusinessException(ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND, {
        id: LINE_ID,
      }),
    );

    await expect(
      controller.updateTemplateLine('template-1', LINE_ID, { amount: 1 }, user),
    ).rejects.toMatchObject({ code: 'ERR_TEMPLATE_LINE_NOT_FOUND' });
    await expect(
      controller.deleteTemplateLine('template-1', LINE_ID, user),
    ).rejects.toMatchObject({ code: 'ERR_TEMPLATE_LINE_NOT_FOUND' });
    expect(bulkTemplateLineOperationsUseCase.execute).not.toHaveBeenCalled();
  });

  it('answers a line deleted during its update with a 404 naming it, never a body without data', async () => {
    bulkTemplateLineOperationsUseCase.execute.mockResolvedValue(nothing);

    await expect(
      controller.updateTemplateLine('template-1', LINE_ID, { amount: 1 }, user),
    ).rejects.toMatchObject({
      code: 'ERR_TEMPLATE_LINE_NOT_FOUND',
      details: { id: LINE_ID },
    });
    await expect(
      controller.createTemplateLine('template-1', {} as never, user),
    ).rejects.toMatchObject({ code: 'ERR_TEMPLATE_LINE_FETCH_FAILED' });
  });
});

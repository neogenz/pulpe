import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { UpdateTemplateUseCase } from '@modules/budget-template/application/update-template.use-case';
import { UpdateTemplateTool } from './update-template.tool';

const ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser();

function setup() {
  const useCase = {
    execute: mock(async () => ({
      id: ID,
      name: 'Mois hiver',
      isDefault: true,
    })),
  };
  return {
    useCase,
    tool: new UpdateTemplateTool(useCase as unknown as UpdateTemplateUseCase),
  };
}

describe('UpdateTemplateTool', () => {
  it('should ask what changes and write nothing when no field is given', async () => {
    const { useCase, tool } = setup();

    const result = await tool.execute({ templateId: ID }, user);

    expect(result.text.startsWith('Information manquante')).toBe(true);
    expect(result.wrote).toBe(false);
    expect(useCase.execute).not.toHaveBeenCalled();
  });

  it('should forward the given fields unchanged', async () => {
    const { useCase, tool } = setup();

    const result = await tool.execute(
      {
        templateId: ID,
        name: 'Mois hiver',
        isDefault: true,
      },
      user,
    );

    expect(useCase.execute).toHaveBeenCalledWith(
      ID,
      {
        name: 'Mois hiver',
        description: undefined,
        isDefault: true,
      },
      user,
    );
    expect(result.text).toBe(
      `Modèle modifié (id ${ID}) : Mois hiver · par défaut.`,
    );
  });

  it('should count an emptied description as a change', async () => {
    const { useCase, tool } = setup();

    await tool.execute({ templateId: ID, description: '' }, user);

    expect(useCase.execute).toHaveBeenCalledTimes(1);
  });

  it('should be a destructive, idempotent write tool', () => {
    expect(setup().tool.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});

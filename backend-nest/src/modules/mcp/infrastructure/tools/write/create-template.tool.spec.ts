import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { CreateTemplateUseCase } from '@modules/budget-template/application/create-template.use-case';
import { CreateTemplateTool } from './create-template.tool';

const user = createMockAuthenticatedUser();

function setup() {
  const useCase = {
    execute: mock(async () => ({
      template: { id: 'template-9', name: 'Mois vide' },
      lines: [],
    })),
  };
  return {
    useCase,
    tool: new CreateTemplateTool(useCase as unknown as CreateTemplateUseCase),
  };
}

describe('CreateTemplateTool', () => {
  it('should create an empty, non-default template when isDefault is omitted', async () => {
    const { useCase, tool } = setup();

    const result = await tool.execute({ name: 'Mois vide' }, user);

    expect(useCase.execute).toHaveBeenCalledWith(
      {
        name: 'Mois vide',
        description: undefined,
        isDefault: false,
        lines: [],
      },
      user,
    );
    expect(result.text).toContain('id template-9');
    expect(result.text).toContain('edit_template_lines');
  });

  it('should make the template the default only when asked', async () => {
    const { useCase, tool } = setup();

    await tool.execute(
      {
        name: 'Mois vide',
        description: 'x',
        isDefault: true,
      },
      user,
    );

    expect(useCase.execute).toHaveBeenCalledWith(
      {
        name: 'Mois vide',
        description: 'x',
        isDefault: true,
        lines: [],
      },
      user,
    );
  });

  it('should be a destructive write tool, since isDefault unsets the current default', () => {
    const { tool } = setup();

    expect(tool.name).toBe('create_template');
    expect(tool.mode).toBe('read_write');
    expect(tool.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    });
  });
});

import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { DuplicateTemplateUseCase } from '@modules/budget-template/application/duplicate-template.use-case';
import { DuplicateTemplateTool } from './duplicate-template.tool';

const ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser();

function setup() {
  const useCase = {
    execute: mock(async () => ({
      template: { id: 'copy-1', name: 'Mois été' },
      lines: [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }],
    })),
  };
  return {
    useCase,
    tool: new DuplicateTemplateTool(
      useCase as unknown as DuplicateTemplateUseCase,
    ),
  };
}

describe('DuplicateTemplateTool', () => {
  it('should forward the source id and the new name, and report the copy', async () => {
    const { useCase, tool } = setup();

    const result = await tool.execute(
      { templateId: ID, name: 'Mois été' },
      user,
    );

    expect(useCase.execute).toHaveBeenCalledWith(ID, 'Mois été', user);
    expect(result.text).toContain('id copy-1');
    expect(result.text).toContain('Prévisions copiées : 3.');
  });

  it('should be a non-destructive, non-idempotent write tool', () => {
    const { tool } = setup();

    expect(tool.name).toBe('duplicate_template');
    expect(tool.mode).toBe('read_write');
    expect(tool.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    });
  });
});

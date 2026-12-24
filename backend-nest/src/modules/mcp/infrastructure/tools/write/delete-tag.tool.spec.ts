import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { RemoveTagUseCase } from '@modules/tag/application/remove-tag.use-case';
import { DeleteTagTool } from './delete-tag.tool';

const ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser();

function setup(execute: RemoveTagUseCase['execute']) {
  const useCase = { execute: mock(execute) };
  return {
    useCase,
    tool: new DeleteTagTool(doubleOf<RemoveTagUseCase>(useCase)),
  };
}

describe('DeleteTagTool', () => {
  it('should delete a tag that must exist and confirm it', async () => {
    const { useCase, tool } = setup(async () => {});

    const result = await tool.execute({ tagId: ID }, user);

    expect(useCase.execute).toHaveBeenCalledWith(ID, user, { mustExist: true });
    expect(result.text).toBe(`Tag supprimé (id ${ID}).`);
  });

  it('should let a 500 BusinessException through untouched', async () => {
    const failure = new BusinessException(ERROR_DEFINITIONS.TAG_DELETE_FAILED);
    const { tool } = setup(async () => {
      throw failure;
    });

    await expect(tool.execute({ tagId: ID }, user)).rejects.toBe(failure);
  });

  it('should warn that the tag leaves every prévision and mouvement, and be destructive and idempotent', () => {
    const { tool } = setup(async () => {});

    expect(tool.name).toBe('delete_tag');
    expect(tool.mode).toBe('read_write');
    expect(tool.description).toContain('prévisions');
    expect(tool.description).toContain('mouvements');
    expect(tool.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});

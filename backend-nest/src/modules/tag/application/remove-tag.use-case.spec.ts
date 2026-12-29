import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import { RemoveTagUseCase } from './remove-tag.use-case';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';

const user = createMockAuthenticatedUser();

describe('RemoveTagUseCase', () => {
  let repo: SupabaseTagRepository;
  let useCase: RemoveTagUseCase;

  beforeEach(() => {
    repo = {
      findById: mock().mockResolvedValue({ id: 'tag-1' }),
      delete: mock().mockResolvedValue(undefined),
    } as unknown as SupabaseTagRepository;
    useCase = new RemoveTagUseCase(repo, createMockPinoLogger());
  });

  it('deletes the tag', async () => {
    await useCase.execute('tag-1', user);

    expect(repo.delete).toHaveBeenCalledWith('tag-1');
  });

  it('refuses an unknown tag and deletes nothing when it must exist', async () => {
    const notFound = new BusinessException(ERROR_DEFINITIONS.TAG_NOT_FOUND, {
      id: 'nope',
    });
    (repo.findById as ReturnType<typeof mock>).mockRejectedValue(notFound);

    await expect(
      useCase.execute('nope', user, { mustExist: true }),
    ).rejects.toBe(notFound);
    expect(repo.delete).not.toHaveBeenCalled();

    // The REST route stays idempotent.
    await useCase.execute('nope', user);
    expect(repo.delete).toHaveBeenCalledWith('nope');
  });

  it('rethrows a failed delete', async () => {
    const failure = new Error('TAG_DELETE_FAILED');
    (repo.delete as ReturnType<typeof mock>).mockRejectedValue(failure);

    await expect(useCase.execute('tag-1', user)).rejects.toThrow(failure);
  });
});

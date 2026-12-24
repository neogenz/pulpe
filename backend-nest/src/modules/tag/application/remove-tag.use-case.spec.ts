import { beforeEach, describe, expect, it, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { SupabaseTagRepository } from '../infrastructure/persistence/supabase-tag.repository';
import { RemoveTagUseCase } from './remove-tag.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

describe('RemoveTagUseCase', () => {
  let repo: SupabaseTagRepository;
  let useCase: RemoveTagUseCase;

  beforeEach(() => {
    repo = {
      delete: jest.fn().mockResolvedValue(undefined),
    } as unknown as SupabaseTagRepository;
    useCase = new RemoveTagUseCase(repo, {
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      trace: jest.fn(),
    });
  });

  it('deletes the tag', async () => {
    await useCase.execute('tag-1', user);

    expect(repo.delete).toHaveBeenCalledWith('tag-1');
  });

  it('rethrows a failed delete', async () => {
    const failure = new Error('TAG_DELETE_FAILED');
    (repo.delete as ReturnType<typeof jest.fn>).mockRejectedValue(failure);

    await expect(useCase.execute('tag-1', user)).rejects.toThrow(failure);
  });
});

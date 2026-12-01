import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { CacheService } from '@modules/cache/cache.service';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import { UpdateAssetUseCase } from './update-asset.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;

function setup() {
  const update = mock(async () => ({ id: 'asset-1' }));
  const invalidateForUser = mock(async () => undefined);
  const useCase = new UpdateAssetUseCase(
    { update } as unknown as AssetRepositoryPort,
    { invalidateForUser } as unknown as CacheService,
    { info: mock(() => undefined) } as never,
  );
  return { useCase, update, invalidateForUser };
}

describe('UpdateAssetUseCase', () => {
  it('writes the separation and clears the cached month details', async () => {
    const { useCase, update, invalidateForUser } = setup();

    await useCase.execute('asset-1', { separatedFromBudget: true }, user);

    expect(update).toHaveBeenCalledWith('asset-1', {
      separatedFromBudget: true,
    });
    expect(invalidateForUser).toHaveBeenCalledWith('user-1');
  });

  it('keeps the cache when the separation is untouched', async () => {
    const { useCase, invalidateForUser } = setup();

    await useCase.execute('asset-1', { name: 'Autre' }, user);

    expect(invalidateForUser).not.toHaveBeenCalled();
  });
});

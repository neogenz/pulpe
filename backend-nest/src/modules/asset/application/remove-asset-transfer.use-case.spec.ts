import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import { RemoveAssetTransferUseCase } from './remove-asset-transfer.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;

describe('RemoveAssetTransferUseCase', () => {
  it('CA9, CA15: deletes the transfer or the creation line', async () => {
    const deleteTransfer = mock(async () => undefined);
    const useCase = new RemoveAssetTransferUseCase(
      { deleteTransfer } as unknown as AssetRepositoryPort,
      { info: mock(() => undefined) } as never,
    );

    await useCase.execute('virement', user);

    expect(deleteTransfer).toHaveBeenCalledWith('virement');
  });

  it('answers 404 for an unknown or another user’s transfer', async () => {
    const useCase = new RemoveAssetTransferUseCase(
      {
        deleteTransfer: mock(async () => {
          throw new BusinessException(ERROR_DEFINITIONS.ASSET_NOT_FOUND, {
            id: 'other',
          });
        }),
      } as unknown as AssetRepositoryPort,
      { info: mock(() => undefined) } as never,
    );

    await expect(useCase.execute('other', user)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
  });
});

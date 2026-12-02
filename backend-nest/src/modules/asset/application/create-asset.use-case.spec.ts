import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import { CreateAssetUseCase } from './create-asset.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;

describe('CreateAssetUseCase', () => {
  it('passes the separation choice to the repository', async () => {
    const insertAsset = mock(async (input: unknown) => input);
    const repo = { insertAsset } as unknown as AssetRepositoryPort;
    const logger = { info: mock(() => undefined) };
    const useCase = new CreateAssetUseCase(repo, logger as never);

    await useCase.execute(
      {
        name: 'Chantier Dupont',
        categoryId: 'cat-1',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: true,
        value: 20000,
      },
      user,
    );

    expect(insertAsset).toHaveBeenCalledWith(
      expect.objectContaining({ separatedFromBudget: true }),
    );
  });

  it('refuses a separated account followed by the comparison and creates nothing (PUL-391 CA1)', async () => {
    const insertAsset = mock(async (input: unknown) => input);
    const useCase = new CreateAssetUseCase(
      { insertAsset } as unknown as AssetRepositoryPort,
      { info: mock(() => undefined) } as never,
    );

    await expect(
      useCase.execute(
        {
          name: 'Chantier Dupont',
          categoryId: 'cat-1',
          currency: 'CHF',
          direction: 'own',
          inPulpe: true,
          separatedFromBudget: true,
          value: 20000,
        },
        user,
      ),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
    });
    expect(insertAsset).not.toHaveBeenCalled();
  });
});

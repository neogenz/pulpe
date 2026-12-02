import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AssetCreate } from 'pulpe-shared';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import type { Asset } from '../domain/asset.entity';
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

  describe('funded from a budget account (PUL-393 CA11, CA13)', () => {
    const account = (id: string, overrides: Partial<Asset> = {}): Asset => ({
      id,
      categoryId: 'cat-1',
      name: id,
      currency: 'CHF',
      direction: 'own',
      inPulpe: false,
      archivedAt: null,
      separatedFromBudget: false,
      ...overrides,
    });
    const accounts = [
      account('compte-courant'),
      account('chantier-dupont', { separatedFromBudget: true }),
    ];
    const chantierMartin: AssetCreate = {
      name: 'Chantier Martin',
      categoryId: 'cat-1',
      currency: 'CHF',
      direction: 'own',
      inPulpe: false,
      separatedFromBudget: true,
      value: 3000,
      fundedFromAssetId: 'compte-courant',
    };
    function setup() {
      const insertAsset = mock(async (input: unknown) => input);
      const findAll = mock(async () => accounts);
      const useCase = new CreateAssetUseCase(
        { insertAsset, findAll } as unknown as AssetRepositoryPort,
        { info: mock(() => undefined) } as never,
      );
      return { useCase, insertAsset, findAll };
    }

    it('CA11: hands the funding to the repository with the value as its amount', async () => {
      const { useCase, insertAsset } = setup();

      await useCase.execute(chantierMartin, user);

      expect(insertAsset).toHaveBeenCalledWith(
        expect.objectContaining({
          value: 3000,
          funding: { fromAssetId: 'compte-courant', amount: 3000 },
        }),
      );
    });

    it('CA12: reads no account and funds nothing without the choice', async () => {
      const { useCase, insertAsset, findAll } = setup();

      await useCase.execute(
        { ...chantierMartin, fundedFromAssetId: undefined },
        user,
      );

      expect(findAll).not.toHaveBeenCalled();
      expect(insertAsset).toHaveBeenCalledWith(
        expect.objectContaining({ funding: undefined }),
      );
    });

    it.each([
      ['a debt', { direction: 'owe' as const }],
      ['a value of 0', { value: 0 }],
      ['an account kept in the budget', { separatedFromBudget: false }],
      ['another currency', { currency: 'EUR' as const }],
      ['from a separated account', { fundedFromAssetId: 'chantier-dupont' }],
    ])('CA13: refuses funding %s and creates nothing', async (_, overrides) => {
      const { useCase, insertAsset } = setup();

      await expect(
        useCase.execute({ ...chantierMartin, ...overrides }, user),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
      });
      expect(insertAsset).not.toHaveBeenCalled();
    });
  });
});

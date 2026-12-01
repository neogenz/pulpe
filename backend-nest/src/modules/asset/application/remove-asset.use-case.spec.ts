import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { CacheService } from '@modules/cache/cache.service';
import type { BudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import type { Asset } from '../domain/asset.entity';
import { RemoveAssetUseCase } from './remove-asset.use-case';

const asset = (separatedFromBudget: boolean): Asset => ({
  id: 'asset-1',
  categoryId: 'cat',
  name: 'Chantier Dupont',
  currency: 'CHF',
  direction: 'own',
  inPulpe: true,
  archivedAt: null,
  separatedFromBudget,
});

function setup(separatedFromBudget: boolean) {
  const calls: string[] = [];
  const repo = {
    findAll: mock(async () => [asset(separatedFromBudget)]),
    findMovementBudgets: mock(async () => {
      calls.push('read months');
      return [
        { budgetId: 'oct', month: 10, year: 2026 },
        { budgetId: 'oct', month: 10, year: 2026 },
        { budgetId: 'nov', month: 11, year: 2026 },
      ];
    }),
    delete: mock(async () => {
      calls.push('delete');
    }),
  };
  const cacheService = {
    invalidateForUser: mock(async () => {
      calls.push('invalidate');
    }),
  };
  const recalculate = mock(async (budgetId: string) => {
    calls.push(`recalculate ${budgetId}`);
  });
  const useCase = new RemoveAssetUseCase(
    repo as unknown as AssetRepositoryPort,
    cacheService as unknown as CacheService,
    { recalculate } as unknown as BudgetRecalculationPort,
    { info: mock(() => undefined) } as never,
  );
  return { useCase, calls, repo, cacheService, recalculate };
}

const user = { id: 'user-1' } as AuthenticatedUser;

describe('RemoveAssetUseCase', () => {
  it('should invalidate the user cache after deleting, since linked prévisions lose their asset', async () => {
    const { useCase, calls, cacheService } = setup(false);

    await useCase.execute('asset-1', user);

    expect(calls).toEqual(['delete', 'invalidate']);
    expect(cacheService.invalidateForUser).toHaveBeenCalledWith('user-1');
  });

  it('should read the months before deleting a separated account and recalculate them after (CA10)', async () => {
    const { useCase, calls } = setup(true);

    await useCase.execute('asset-1', user);

    expect(calls).toEqual([
      'read months',
      'delete',
      'invalidate',
      'recalculate oct',
      'recalculate nov',
    ]);
  });

  it('should recalculate nothing for an account of the budget', async () => {
    const { useCase, repo, recalculate } = setup(false);

    await useCase.execute('asset-1', user);

    expect(repo.findMovementBudgets).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
  });

  it('should answer a critical partial failure when a recalculation fails after the delete', async () => {
    const { useCase, repo, recalculate } = setup(true);
    recalculate.mockImplementation(async () => {
      throw new Error('down');
    });

    await expect(useCase.execute('asset-1', user)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_DELETE_FAILED.code,
      loggingContext: { severity: 'critical', partialFailure: true },
    });
    expect(repo.delete).toHaveBeenCalledTimes(1);
  });
});

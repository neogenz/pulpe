import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { CacheService } from '@modules/cache/cache.service';
import type { PrecomputedBudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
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
  const computeEndingBalances = mock(async (budgetIds: readonly string[]) => {
    calls.push(`compute ${budgetIds.join(',')}`);
    return budgetIds.map((budgetId) => ({ budgetId, endingBalance: 11000 }));
  });
  const persistEndingBalances = mock(async () => {
    calls.push('persist');
  });
  const useCase = new RemoveAssetUseCase(
    repo as unknown as AssetRepositoryPort,
    cacheService as unknown as CacheService,
    {
      computeEndingBalances,
      persistEndingBalances,
    } as unknown as PrecomputedBudgetRecalculationPort,
    { info: mock(() => undefined) } as never,
  );
  return {
    useCase,
    calls,
    repo,
    cacheService,
    computeEndingBalances,
    persistEndingBalances,
  };
}

const user = { id: 'user-1' } as AuthenticatedUser;

describe('RemoveAssetUseCase', () => {
  it('should invalidate the user cache after deleting, since linked prévisions lose their asset', async () => {
    const { useCase, calls, cacheService } = setup(false);

    await useCase.execute('asset-1', user);

    expect(calls).toEqual(['compute ', 'delete', 'invalidate', 'persist']);
    expect(cacheService.invalidateForUser).toHaveBeenCalledWith('user-1');
  });

  it('should read and compute the months before deleting a separated account and persist them after (CA10)', async () => {
    const { useCase, calls } = setup(true);

    await useCase.execute('asset-1', user);

    expect(calls).toEqual([
      'read months',
      'compute oct,nov',
      'delete',
      'invalidate',
      'persist',
    ]);
  });

  it('should recalculate nothing for an account of the budget', async () => {
    const { useCase, repo, computeEndingBalances } = setup(false);

    await useCase.execute('asset-1', user);

    expect(repo.findMovementBudgets).not.toHaveBeenCalled();
    expect(computeEndingBalances).toHaveBeenCalledWith([], expect.anything());
  });

  it('should delete nothing when a month cannot be computed', async () => {
    const { useCase, repo, cacheService, computeEndingBalances } = setup(true);
    computeEndingBalances.mockImplementation(async () => {
      throw new Error('down');
    });

    await expect(useCase.execute('asset-1', user)).rejects.toThrow('down');
    expect(repo.delete).not.toHaveBeenCalled();
    expect(cacheService.invalidateForUser).not.toHaveBeenCalled();
  });

  it('should answer a critical partial failure when persisting fails after the delete', async () => {
    const { useCase, repo, persistEndingBalances } = setup(true);
    persistEndingBalances.mockImplementation(async () => {
      throw new Error('down');
    });

    await expect(useCase.execute('asset-1', user)).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_DELETE_FAILED.code,
      loggingContext: { severity: 'critical', partialFailure: true },
    });
    expect(repo.delete).toHaveBeenCalledTimes(1);
  });
});

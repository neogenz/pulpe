import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { CacheService } from '@modules/cache/cache.service';
import type { BudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import type { Asset, MovementBudget } from '../domain/asset.entity';
import { UpdateAssetUseCase } from './update-asset.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;

const stored = (overrides: Partial<Asset> = {}): Asset => ({
  id: 'asset-1',
  categoryId: 'cat',
  name: 'Chantier Dupont',
  currency: 'CHF',
  direction: 'own',
  inPulpe: true,
  archivedAt: null,
  separatedFromBudget: false,
  ...overrides,
});

// Acompte Dupont and Bois in October, Carreleur in November.
const TICKET_MOVEMENTS: MovementBudget[] = [
  { budgetId: 'oct', month: 10, year: 2026 },
  { budgetId: 'oct', month: 10, year: 2026 },
  { budgetId: 'nov', month: 11, year: 2026 },
];

function setup(asset: Asset = stored()) {
  const calls: string[] = [];
  const update = mock(async () => {
    calls.push('update');
    return { id: 'asset-1' };
  });
  const findAll = mock(async () => [asset]);
  const findMovementBudgets = mock(async () => TICKET_MOVEMENTS);
  const invalidateForUser = mock(async () => {
    calls.push('invalidate');
  });
  const recalculate = mock(async (budgetId: string) => {
    calls.push(`recalculate ${budgetId}`);
  });
  const useCase = new UpdateAssetUseCase(
    { update, findAll, findMovementBudgets } as unknown as AssetRepositoryPort,
    { invalidateForUser } as unknown as CacheService,
    { recalculate } as unknown as BudgetRecalculationPort,
    { info: mock(() => undefined) } as never,
  );
  return {
    useCase,
    calls,
    update,
    findMovementBudgets,
    invalidateForUser,
    recalculate,
  };
}

describe('UpdateAssetUseCase', () => {
  it('writes the separation, clears the cache, then recalculates each touched month once (CA2)', async () => {
    const { useCase, calls, update } = setup();

    await useCase.execute('asset-1', { separatedFromBudget: true }, user);

    expect(update).toHaveBeenCalledWith('asset-1', {
      separatedFromBudget: true,
    });
    expect(calls).toEqual([
      'update',
      'invalidate',
      'recalculate oct',
      'recalculate nov',
    ]);
  });

  it('recalculates the months when the account goes back to the budget (CA4)', async () => {
    const { useCase, recalculate } = setup(
      stored({ separatedFromBudget: true }),
    );

    await useCase.execute('asset-1', { separatedFromBudget: false }, user);

    expect(recalculate).toHaveBeenCalledTimes(2);
  });

  it('refuses an archived account and writes nothing (CA9)', async () => {
    const { useCase, update, invalidateForUser, recalculate } = setup(
      stored({ archivedAt: '2026-11-01T00:00:00Z' }),
    );

    await expect(
      useCase.execute('asset-1', { separatedFromBudget: true }, user),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
    });
    expect(update).not.toHaveBeenCalled();
    expect(invalidateForUser).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
  });

  it('lets a patch that unarchives the account change its side', async () => {
    const { useCase, update } = setup(
      stored({ archivedAt: '2026-11-01T00:00:00Z' }),
    );

    await useCase.execute(
      'asset-1',
      { separatedFromBudget: true, archived: false },
      user,
    );

    expect(update).toHaveBeenCalledTimes(1);
  });

  it('clears the cache but recalculates nothing when the setting is sent unchanged', async () => {
    const { useCase, invalidateForUser, findMovementBudgets, recalculate } =
      setup();

    await useCase.execute('asset-1', { separatedFromBudget: false }, user);

    expect(invalidateForUser).toHaveBeenCalledWith('user-1');
    expect(findMovementBudgets).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
  });

  it('keeps the cache and the months when the separation is untouched', async () => {
    const { useCase, invalidateForUser, recalculate } = setup(
      stored({ separatedFromBudget: true }),
    );

    await useCase.execute('asset-1', { name: 'Autre' }, user);

    expect(invalidateForUser).not.toHaveBeenCalled();
    expect(recalculate).not.toHaveBeenCalled();
  });

  it('answers a critical partial failure when a recalculation fails after the write', async () => {
    const { useCase, update, recalculate } = setup();
    recalculate.mockImplementation(async () => {
      throw new Error('down');
    });

    await expect(
      useCase.execute('asset-1', { separatedFromBudget: true }, user),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_UPDATE_FAILED.code,
      loggingContext: { severity: 'critical', partialFailure: true },
    });
    expect(update).toHaveBeenCalledTimes(1);
  });
});

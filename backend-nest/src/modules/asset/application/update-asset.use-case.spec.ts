import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { CacheService } from '@modules/cache/cache.service';
import type { PrecomputedBudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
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
  const computeEndingBalances = mock(async (budgetIds: readonly string[]) => {
    calls.push(`compute ${budgetIds.join(',')}`);
    return budgetIds.map((budgetId) => ({ budgetId, endingBalance: 6000 }));
  });
  const persistEndingBalances = mock(async () => {
    calls.push('persist');
  });
  const useCase = new UpdateAssetUseCase(
    { update, findAll, findMovementBudgets } as unknown as AssetRepositoryPort,
    { invalidateForUser } as unknown as CacheService,
    {
      computeEndingBalances,
      persistEndingBalances,
    } as unknown as PrecomputedBudgetRecalculationPort,
    { info: mock(() => undefined) } as never,
  );
  return {
    useCase,
    calls,
    update,
    findMovementBudgets,
    invalidateForUser,
    computeEndingBalances,
    persistEndingBalances,
  };
}

describe('UpdateAssetUseCase', () => {
  it('computes each touched month, writes the separation of a followed account, clears the cache, then persists the results (CA2, PUL-391 CA1)', async () => {
    const { useCase, calls, update } = setup();

    await useCase.execute('asset-1', { separatedFromBudget: true }, user);

    expect(update).toHaveBeenCalledWith('asset-1', {
      separatedFromBudget: true,
    });
    expect(calls).toEqual([
      'compute oct,nov',
      'update',
      'invalidate',
      'persist',
    ]);
  });

  it('recalculates the months when the account goes back to the budget (CA4)', async () => {
    const { useCase, computeEndingBalances } = setup(
      stored({ separatedFromBudget: true }),
    );

    await useCase.execute('asset-1', { separatedFromBudget: false }, user);

    expect(computeEndingBalances).toHaveBeenCalledWith(
      ['oct', 'nov'],
      [expect.objectContaining({ id: 'asset-1', separatedFromBudget: false })],
    );
  });

  it('refuses an archived account and writes nothing (CA9)', async () => {
    const { useCase, update, invalidateForUser, computeEndingBalances } = setup(
      stored({ archivedAt: '2026-11-01T00:00:00Z' }),
    );

    await expect(
      useCase.execute('asset-1', { separatedFromBudget: true }, user),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
    });
    expect(update).not.toHaveBeenCalled();
    expect(invalidateForUser).not.toHaveBeenCalled();
    expect(computeEndingBalances).not.toHaveBeenCalled();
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
    const {
      useCase,
      invalidateForUser,
      findMovementBudgets,
      computeEndingBalances,
    } = setup();

    await useCase.execute('asset-1', { separatedFromBudget: false }, user);

    expect(invalidateForUser).toHaveBeenCalledWith('user-1');
    expect(findMovementBudgets).not.toHaveBeenCalled();
    expect(computeEndingBalances).not.toHaveBeenCalled();
  });

  it('keeps the cache and the months when the separation is untouched', async () => {
    const { useCase, invalidateForUser, computeEndingBalances } = setup(
      stored({ separatedFromBudget: true }),
    );

    await useCase.execute('asset-1', { name: 'Autre' }, user);

    expect(invalidateForUser).not.toHaveBeenCalled();
    expect(computeEndingBalances).not.toHaveBeenCalled();
  });

  it('writes nothing when a month cannot be computed', async () => {
    const {
      useCase,
      update,
      invalidateForUser,
      computeEndingBalances,
      persistEndingBalances,
    } = setup();
    computeEndingBalances.mockImplementation(async () => {
      throw new Error('down');
    });

    await expect(
      useCase.execute('asset-1', { separatedFromBudget: true }, user),
    ).rejects.toThrow('down');
    expect(update).not.toHaveBeenCalled();
    expect(invalidateForUser).not.toHaveBeenCalled();
    expect(persistEndingBalances).not.toHaveBeenCalled();
  });

  it('still changes the side when a month is skipped as undecryptable', async () => {
    const { useCase, update, persistEndingBalances, computeEndingBalances } =
      setup();
    computeEndingBalances.mockImplementation(async () => [
      { budgetId: 'nov', endingBalance: 6000 },
    ]);

    await useCase.execute('asset-1', { separatedFromBudget: true }, user);

    expect(update).toHaveBeenCalledTimes(1);
    expect(persistEndingBalances).toHaveBeenCalledWith([
      { budgetId: 'nov', endingBalance: 6000 },
    ]);
  });

  it('refuses to follow a separated account and writes nothing (PUL-391 CA1)', async () => {
    const { useCase, update, invalidateForUser } = setup(
      stored({ separatedFromBudget: true, inPulpe: false }),
    );

    await expect(
      useCase.execute('asset-1', { inPulpe: true }, user),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
    });
    expect(update).not.toHaveBeenCalled();
    expect(invalidateForUser).not.toHaveBeenCalled();
  });

  it('answers a critical partial failure when persisting fails after the write', async () => {
    const { useCase, update, persistEndingBalances } = setup();
    persistEndingBalances.mockImplementation(async () => {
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

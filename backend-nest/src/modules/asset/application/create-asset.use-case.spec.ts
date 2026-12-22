import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
} from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AssetCreate } from 'pulpe-shared';
import type { CacheService } from '@modules/cache/cache.service';
import type { BudgetRecalculationPort } from '@modules/budget/domain/ports/budget-recalculation.port';
import type { UserRepositoryPort } from '@modules/user/domain/ports/user-repository.port';
import type { AssetRepositoryPort } from '../domain/ports/asset-repository.port';
import type { Asset } from '../domain/asset.entity';
import { CreateAssetUseCase } from './create-asset.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;

/** A use case whose collaborators record their calls in order. */
function build(accounts: Asset[] = []) {
  const calls: string[] = [];
  const insertAsset = mock(async (input: { name: string }) => {
    calls.push('insert');
    return { id: 'new', ...input };
  });
  const findAll = mock(async () => accounts);
  const findBudgetId = mock(async (month: number, year: number) =>
    month === 11 && year === 2026 ? 'nov' : null,
  );
  const findSettings = mock(async () => ({ currency: 'CHF' }));
  const recalculate = mock(async (budgetId: string) => {
    calls.push(`recalculate ${budgetId}`);
  });
  const invalidateForUser = mock(async () => {
    calls.push('invalidate');
  });
  const logger = { info: mock(() => undefined), warn: mock(() => undefined) };
  const useCase = new CreateAssetUseCase(
    { insertAsset, findAll, findBudgetId } as unknown as AssetRepositoryPort,
    { findSettings } as unknown as UserRepositoryPort,
    { recalculate } as unknown as BudgetRecalculationPort,
    { invalidateForUser } as unknown as CacheService,
    logger as never,
  );
  return {
    useCase,
    calls,
    insertAsset,
    findAll,
    findBudgetId,
    findSettings,
    recalculate,
    invalidateForUser,
    logger,
  };
}

describe('CreateAssetUseCase', () => {
  it('passes the separation choice to the repository', async () => {
    const { useCase, insertAsset, findSettings } = build();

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
    expect(findSettings).not.toHaveBeenCalled();
  });

  it('refuses a separated account followed by the comparison and creates nothing (PUL-391 CA1)', async () => {
    const { useCase, insertAsset } = build();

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
      account('compte-pro'),
      account('livret-eur', { currency: 'EUR' }),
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
      fundedFromBudget: false,
    };
    const setup = () => build(accounts);
    afterEach(() => setSystemTime());

    it('CA11: hands the funding to the repository with the value as its amount', async () => {
      const { useCase, insertAsset } = setup();

      await useCase.execute(chantierMartin, user);

      expect(insertAsset).toHaveBeenCalledWith(
        expect.objectContaining({
          value: 3000,
          funding: { fromAssetId: 'compte-courant' },
        }),
      );
    });

    it('CA12: reads no account and funds nothing without the choice', async () => {
      const { useCase, insertAsset, findAll } = setup();

      await useCase.execute(
        {
          ...chantierMartin,
          fundedFromAssetId: undefined,
          fundedFromBudget: undefined,
        },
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
      [
        'another currency',
        { currency: 'EUR' as const, fundedFromBudget: undefined },
      ],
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

    describe('« Cet argent compte-t-il déjà dans ton budget ? » (PUL-393 decision B)', () => {
      const yes = { ...chantierMartin, fundedFromBudget: true };
      // November has a budget: a refusal below comes from its own rule.
      beforeEach(() => setSystemTime(new Date('2026-11-12T10:00:00+01:00')));

      it('« Oui »: writes the Dépense into the current budget, then recalculates it and clears the cache', async () => {
        const { useCase, calls, insertAsset, findBudgetId } = setup();

        await useCase.execute(yes, user);

        expect(findBudgetId).toHaveBeenCalledWith(11, 2026);
        expect(insertAsset).toHaveBeenCalledWith(
          expect.objectContaining({
            value: 3000,
            funding: { fromAssetId: 'compte-courant', budgetId: 'nov' },
          }),
        );
        expect(calls).toEqual(['insert', 'recalculate nov', 'invalidate']);
      });

      it('« Non »: keeps the creation line, with no budget read, recalculation nor cache clear', async () => {
        const { useCase, calls, insertAsset, findBudgetId } = setup();

        await useCase.execute(chantierMartin, user);

        expect(findBudgetId).not.toHaveBeenCalled();
        expect(insertAsset).toHaveBeenCalledWith(
          expect.objectContaining({
            funding: { fromAssetId: 'compte-courant' },
          }),
        );
        expect(calls).toEqual(['insert']);
      });

      it.each([
        [
          'a funded creation in the budget currency without an answer',
          { ...chantierMartin, fundedFromBudget: undefined },
        ],
        [
          'an answer without a source account',
          { ...yes, fundedFromAssetId: undefined },
        ],
        [
          'an answer on an account in another currency',
          { ...yes, currency: 'EUR' as const, fundedFromAssetId: 'livret-eur' },
        ],
      ])('refuses %s and creates nothing', async (_, dto) => {
        const { useCase, insertAsset } = setup();

        await expect(useCase.execute(dto, user)).rejects.toMatchObject({
          code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
        });
        expect(insertAsset).not.toHaveBeenCalled();
      });

      it('asks the answer in the currency of the user, read from the settings', async () => {
        const { useCase, insertAsset, findSettings } = setup();
        findSettings.mockImplementation(async () => ({ currency: 'EUR' }));

        await expect(useCase.execute(yes, user)).rejects.toMatchObject({
          code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
        });
        expect(insertAsset).not.toHaveBeenCalled();
      });

      it('refuses « Oui » without a budget this month and creates nothing', async () => {
        setSystemTime(new Date('2027-03-12T10:00:00+01:00'));
        const { useCase, insertAsset } = setup();

        await expect(useCase.execute(yes, user)).rejects.toMatchObject({
          code: ERROR_DEFINITIONS.ASSET_FUNDING_NEEDS_BUDGET.code,
        });
        expect(insertAsset).not.toHaveBeenCalled();
      });

      it('returns the created account when the recalculation fails, so a retry never creates it twice', async () => {
        const { useCase, recalculate, invalidateForUser, logger } = setup();
        recalculate.mockImplementation(async () => {
          throw new Error('down');
        });

        await expect(useCase.execute(yes, user)).resolves.toMatchObject({
          id: 'new',
        });
        expect(logger.warn).toHaveBeenCalledWith(
          expect.objectContaining({
            severity: 'critical',
            partialFailure: true,
          }),
          expect.any(String),
        );
        expect(invalidateForUser).toHaveBeenCalledWith('user-1');
      });
    });

    describe('« Son argent est sur » at creation (PUL-391 decision A)', () => {
      it('passes a holding account the list offers, never derived from the source', async () => {
        const { useCase, insertAsset } = setup();

        await useCase.execute(
          { ...chantierMartin, holdingAccountId: 'compte-pro' },
          user,
        );
        await useCase.execute(chantierMartin, user);

        expect(insertAsset.mock.calls.map(([input]) => input)).toEqual([
          expect.objectContaining({ holdingAccountId: 'compte-pro' }),
          expect.not.objectContaining({ holdingAccountId: expect.anything() }),
        ]);
      });

      it.each([
        ['a separated holder', { holdingAccountId: 'chantier-dupont' }],
        [
          'a holder on an account of the budget',
          {
            holdingAccountId: 'compte-pro',
            separatedFromBudget: false,
            fundedFromAssetId: undefined,
            fundedFromBudget: undefined,
          },
        ],
      ])('refuses %s and creates nothing', async (_, overrides) => {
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
});

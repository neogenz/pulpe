import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
} from 'bun:test';
import type { AssetTransferUpdate } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { Asset, AssetTransfer } from '../domain/asset.entity';
import { UpdateAssetTransferUseCase } from './update-asset-transfer.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;
const NOW = '2026-11-12T09:00:00.000Z';

function account(id: string, overrides: Partial<Asset> = {}): Asset {
  return {
    id,
    categoryId: 'cat',
    name: id,
    currency: 'CHF',
    direction: 'own',
    inPulpe: false,
    archivedAt: null,
    separatedFromBudget: false,
    ...overrides,
  };
}

const ACCOUNTS = [
  account('compte-courant'),
  account('revolut'),
  account('livret'),
  account('chantier-dupont', { separatedFromBudget: true }),
  account('chantier-martin', { separatedFromBudget: true }),
];
const CA2: AssetTransfer = {
  id: 'virement',
  fromAssetId: 'compte-courant',
  toAssetId: 'revolut',
  amount: 600,
  transferredAt: NOW,
  isCreation: false,
};
const CREATION: AssetTransfer = {
  ...CA2,
  id: 'creation',
  toAssetId: 'chantier-martin',
  amount: 3000,
  isCreation: true,
};

function setup(stored: AssetTransfer | null, accounts = ACCOUNTS) {
  const findTransfer = mock(async () => stored);
  const findAll = mock(async () => accounts);
  const updateTransfer = mock(
    async (
      _id: string,
      patch: AssetTransferUpdate,
    ): Promise<AssetTransfer> => ({
      ...stored!,
      ...patch,
      transferredAt: patch.transferredAt ?? stored!.transferredAt,
    }),
  );
  const useCase = new UpdateAssetTransferUseCase(
    {
      findTransfer,
      findAll,
      updateTransfer,
    } as unknown as SupabaseAssetRepository,
    { info: mock(() => undefined) } as never,
  );
  return {
    update: (patch: AssetTransferUpdate) =>
      useCase.execute(stored?.id ?? 'unknown', patch, user),
    findAll,
    updateTransfer,
  };
}

const refused = { code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code };

describe('UpdateAssetTransferUseCase', () => {
  beforeEach(() => setSystemTime(new Date(NOW)));
  afterEach(() => setSystemTime());

  it('CA8: changes the amount without reading any account', async () => {
    const { update, findAll, updateTransfer } = setup(CA2);

    await update({ amount: 700 });

    expect(updateTransfer).toHaveBeenCalledWith('virement', { amount: 700 });
    expect(findAll).not.toHaveBeenCalled();
  });

  it('CA8: moves the transfer to two other accounts and to a past day', async () => {
    const { update, updateTransfer } = setup(CA2);
    const patch = {
      fromAssetId: 'livret',
      toAssetId: 'compte-courant',
      transferredAt: '2026-11-09T23:00:00.000Z',
    };

    await update(patch);

    expect(updateTransfer).toHaveBeenCalledWith('virement', patch);
  });

  it('keeps a transfer editable when its « Vers » was archived or moved to the other side', async () => {
    for (const changed of [
      { archivedAt: '2026-11-11T00:00:00.000Z' },
      { separatedFromBudget: true },
    ]) {
      const accounts = ACCOUNTS.map((a) =>
        a.id === 'revolut' ? { ...a, ...changed } : a,
      );
      const { update, updateTransfer } = setup(CA2, accounts);

      await update({ amount: 700, transferredAt: null });
      await update({ fromAssetId: 'compte-courant', toAssetId: 'revolut' });

      expect(updateTransfer).toHaveBeenCalledTimes(2);
    }
  });

  it('re-checks the whole pair when « De » changes on such a transfer', async () => {
    const accounts = ACCOUNTS.map((a) =>
      a.id === 'revolut' ? { ...a, archivedAt: '2026-11-11T00:00:00.000Z' } : a,
    );
    const { update, updateTransfer } = setup(CA2, accounts);

    await expect(update({ fromAssetId: 'livret' })).rejects.toMatchObject(
      refused,
    );
    expect(updateTransfer).not.toHaveBeenCalled();
  });

  it('refuses « De » Chantier Dupont on Compte courant → Revolut: the pair would cross the sides', async () => {
    const { update, updateTransfer } = setup(CA2);

    await expect(
      update({ fromAssetId: 'chantier-dupont' }),
    ).rejects.toMatchObject(refused);
    expect(updateTransfer).not.toHaveBeenCalled();
  });

  it('refuses a future instant', async () => {
    const { update, updateTransfer } = setup(CA2);

    await expect(
      update({ transferredAt: '2026-11-13T00:00:00.000Z' }),
    ).rejects.toMatchObject(refused);
    expect(updateTransfer).not.toHaveBeenCalled();
  });

  it('CA14: changes only the amount of a creation line', async () => {
    const { update, updateTransfer } = setup(CREATION);

    await update({ amount: 3500 });
    for (const patch of [
      { transferredAt: '2026-11-11T00:00:00.000Z' },
      { transferredAt: null },
      { fromAssetId: 'revolut' },
      { toAssetId: 'chantier-dupont', amount: 3500 },
    ]) {
      await expect(update(patch)).rejects.toMatchObject(refused);
    }

    expect(updateTransfer).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for an unknown or another user’s transfer', async () => {
    const { update, updateTransfer } = setup(null);

    await expect(update({ amount: 700 })).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
    expect(updateTransfer).not.toHaveBeenCalled();
  });
});

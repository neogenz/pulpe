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
import type { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { Asset, AssetTransfer } from '../domain/asset.entity';
import { CreateAssetTransferUseCase } from './create-asset-transfer.use-case';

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

// PUL-393 shared case set.
const ACCOUNTS = [
  account('compte-courant'),
  account('revolut'),
  account('chantier-dupont', { separatedFromBudget: true }),
  account('chantier-martin', { separatedFromBudget: true }),
  account('chantier-lyon', { separatedFromBudget: true, currency: 'EUR' }),
  account('credit-auto', { direction: 'owe' }),
  account('ancien', { archivedAt: '2026-10-01T00:00:00.000Z' }),
];

function setup() {
  const insertTransfer = mock(
    async (input: {
      fromAssetId: string;
      toAssetId: string;
      amount: number;
      transferredAt?: string;
    }): Promise<AssetTransfer> => ({
      id: 'virement',
      ...input,
      transferredAt: input.transferredAt ?? NOW,
      isCreation: false,
    }),
  );
  const findAll = mock(async () => ACCOUNTS);
  const useCase = new CreateAssetTransferUseCase(
    { insertTransfer, findAll } as unknown as SupabaseAssetRepository,
    { info: mock(() => undefined) } as never,
  );
  return { useCase, insertTransfer };
}

const refused = {
  code: ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION.code,
};

describe('CreateAssetTransferUseCase', () => {
  beforeEach(() => setSystemTime(new Date(NOW)));
  afterEach(() => setSystemTime());

  it('CA2: notes 600 from the Compte courant to Revolut, the plain amount going to the repository', async () => {
    const { useCase, insertTransfer } = setup();

    const transfer = await useCase.execute(
      { fromAssetId: 'compte-courant', toAssetId: 'revolut', amount: 600 },
      user,
    );

    expect(insertTransfer).toHaveBeenCalledWith({
      fromAssetId: 'compte-courant',
      toAssetId: 'revolut',
      amount: 600,
    });
    expect(transfer).toMatchObject({ id: 'virement', amount: 600 });
  });

  it('CA6: notes a transfer between two separated accounts', async () => {
    const { useCase, insertTransfer } = setup();

    await useCase.execute(
      {
        fromAssetId: 'chantier-dupont',
        toAssetId: 'chantier-martin',
        amount: 2000,
      },
      user,
    );

    expect(insertTransfer).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'Chantier Dupont from the Compte courant (CA4)',
      'compte-courant',
      'chantier-dupont',
    ],
    ['CHF to EUR (CA7)', 'compte-courant', 'chantier-lyon'],
    ['to a debt', 'compte-courant', 'credit-auto'],
    ['from an archived account', 'ancien', 'revolut'],
    ['the same account twice', 'revolut', 'revolut'],
  ])('refuses %s and writes nothing', async (_, fromAssetId, toAssetId) => {
    const { useCase, insertTransfer } = setup();

    await expect(
      useCase.execute({ fromAssetId, toAssetId, amount: 600 }, user),
    ).rejects.toMatchObject(refused);
    expect(insertTransfer).not.toHaveBeenCalled();
  });

  it('CA10: accepts the start of a past day and refuses a future instant', async () => {
    const { useCase, insertTransfer } = setup();
    const pair = {
      fromAssetId: 'compte-courant',
      toAssetId: 'revolut',
      amount: 600,
    };

    await useCase.execute(
      { ...pair, transferredAt: '2026-11-09T23:00:00.000Z' },
      user,
    );
    await expect(
      useCase.execute(
        { ...pair, transferredAt: '2026-11-12T09:00:01.000Z' },
        user,
      ),
    ).rejects.toMatchObject(refused);
    expect(insertTransfer).toHaveBeenCalledTimes(1);
  });
});

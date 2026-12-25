import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { Asset } from '../domain/asset.entity';
import { RecordAssetSnapshotsUseCase } from './record-asset-snapshots.use-case';
import { anAsset } from '@/test/builders';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';

const user = createMockAuthenticatedUser();

const account: Asset = anAsset({
  id: 'own-1',
  categoryId: 'cat-1',
  name: 'Compte UBS',
  inPulpe: true,
});
const leasing: Asset = {
  ...account,
  id: 'owe-1',
  name: 'Leasing',
  direction: 'owe',
};

describe('RecordAssetSnapshotsUseCase', () => {
  let repo: {
    findAll: ReturnType<typeof mock>;
    insertSnapshots: ReturnType<typeof mock>;
  };
  let useCase: RecordAssetSnapshotsUseCase;

  beforeEach(() => {
    repo = {
      findAll: mock(async () => [account, leasing]),
      insertSnapshots: mock(async () => '2026-11-03T10:00:00.000Z'),
    };
    useCase = new RecordAssetSnapshotsUseCase(
      repo as unknown as SupabaseAssetRepository,
      createMockPinoLogger(),
    );
  });

  it('writes every item in one call and returns the shared recordedAt', async () => {
    const items = [
      { assetId: account.id, value: 1500 },
      { assetId: leasing.id, value: 7000 },
    ];

    const recordedAt = await useCase.execute({ items }, user);

    expect(repo.insertSnapshots).toHaveBeenCalledTimes(1);
    expect(repo.insertSnapshots).toHaveBeenCalledWith(items);
    expect(recordedAt).toBe('2026-11-03T10:00:00.000Z');
  });

  it('accepts a negative value on an own asset (overdraft)', async () => {
    await useCase.execute(
      { items: [{ assetId: account.id, value: -200 }] },
      user,
    );

    expect(repo.insertSnapshots).toHaveBeenCalledWith([
      { assetId: account.id, value: -200 },
    ]);
  });

  it('accepts zero on an owe asset (debt paid off)', async () => {
    await useCase.execute({ items: [{ assetId: leasing.id, value: 0 }] }, user);

    expect(repo.insertSnapshots).toHaveBeenCalledTimes(1);
  });

  it('refuses a negative value on an owe asset and writes nothing', async () => {
    const result = useCase.execute(
      {
        items: [
          { assetId: account.id, value: 10 },
          { assetId: leasing.id, value: -50 },
        ],
      },
      user,
    );

    await expect(result).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_VALUE_INVALID.code,
    });
    expect(repo.insertSnapshots).not.toHaveBeenCalled();
  });

  it('refuses an asset the user does not own with ASSET_NOT_FOUND and writes nothing', async () => {
    const result = useCase.execute(
      {
        items: [
          { assetId: account.id, value: 10 },
          { assetId: 'someone-elses', value: 10 },
        ],
      },
      user,
    );

    await expect(result).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
    expect(repo.insertSnapshots).not.toHaveBeenCalled();
  });
});

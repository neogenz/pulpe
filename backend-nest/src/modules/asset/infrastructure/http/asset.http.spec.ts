import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  assetHistoryResponseSchema,
  assetTransferResponseSchema,
  deleteResponseSchema,
} from 'pulpe-shared';
import { HTTP_USER_ID, httpApp } from '@/test/http-app';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { CreateAssetTransferUseCase } from '../../application/create-asset-transfer.use-case';
import { CreateAssetUseCase } from '../../application/create-asset.use-case';
import { DismissAssetSuggestionUseCase } from '../../application/dismiss-asset-suggestion.use-case';
import { GetAssetBudgetImpactUseCase } from '../../application/get-asset-budget-impact.use-case';
import { GetAssetHistoryUseCase } from '../../application/get-asset-history.use-case';
import { GetNetWorthUseCase } from '../../application/get-net-worth.use-case';
import { RecordAssetSnapshotsUseCase } from '../../application/record-asset-snapshots.use-case';
import { RemoveAssetTransferUseCase } from '../../application/remove-asset-transfer.use-case';
import { RemoveAssetUseCase } from '../../application/remove-asset.use-case';
import { UpdateAssetTransferUseCase } from '../../application/update-asset-transfer.use-case';
import { UpdateAssetUseCase } from '../../application/update-asset.use-case';
import type {
  AssetHistoryPage,
  AssetTransfer,
} from '../../domain/asset.entity';
import { AssetController } from './asset.controller';

const ASSET_ID = '00000000-0000-4000-8000-0000000000c0';
const OTHER_ASSET_ID = '00000000-0000-4000-8000-0000000000c1';
const TRANSFER_ID = '00000000-0000-4000-8000-0000000000f0';
const CURSOR = `1793786400000.1.${ASSET_ID}`;

const page: AssetHistoryPage = {
  asset: {
    id: ASSET_ID,
    categoryId: ASSET_ID,
    name: 'Compte courant',
    currency: 'CHF',
    direction: 'own',
    inPulpe: true,
    separatedFromBudget: false,
    archivedAt: null,
    recordedValue: 5_000,
    latestRecordedAt: '2026-11-01T08:00:00.000Z',
    value: 9_420,
    convertedValue: 9_420,
  },
  monthEndProjection: { month: 11, year: 2026, value: 8_000 },
  entries: [
    {
      type: 'movement',
      id: ASSET_ID,
      at: '2026-11-10T10:00:00.000Z',
      name: 'Salaire',
      effect: 6_000,
      supersededAt: null,
    },
  ],
  nextCursor: CURSOR,
};
const getHistory = { execute: mock(() => Promise.resolve(page)) };

const transfer: AssetTransfer = {
  id: TRANSFER_ID,
  fromAssetId: ASSET_ID,
  toAssetId: OTHER_ASSET_ID,
  amount: 600,
  transferredAt: '2026-11-12T09:00:00+00:00',
  isCreation: false,
};
const createTransfer = { execute: mock(() => Promise.resolve(transfer)) };
const updateTransfer = { execute: mock(() => Promise.resolve(transfer)) };
const removeTransfer = { execute: mock(() => Promise.resolve()) };

let app: INestApplication;

beforeAll(async () => {
  app = await httpApp(AssetController, [
    { provide: GetAssetHistoryUseCase, useValue: getHistory },
    { provide: CreateAssetTransferUseCase, useValue: createTransfer },
    { provide: UpdateAssetTransferUseCase, useValue: updateTransfer },
    { provide: RemoveAssetTransferUseCase, useValue: removeTransfer },
    ...[
      GetNetWorthUseCase,
      GetAssetBudgetImpactUseCase,
      CreateAssetUseCase,
      UpdateAssetUseCase,
      RemoveAssetUseCase,
      RecordAssetSnapshotsUseCase,
      DismissAssetSuggestionUseCase,
    ].map((unused) => ({ provide: unused, useValue: {} })),
  ]);
});

afterAll(async () => {
  await app?.close();
});

describe('GET /api/v1/assets/:id/history', () => {
  it('answers the asset as on Mon patrimoine and a page, a first page of 30 by default', async () => {
    getHistory.execute.mockClear();

    const res = await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history`)
      .expect(200);

    const body = assetHistoryResponseSchema.parse(res.body);
    const { value: latestValue, ...asset } = page.asset;
    expect(res.body.data).toEqual({
      ...page,
      asset: {
        ...asset,
        holdingAccountId: null,
        latestValue,
        suggestion: null,
      },
    });
    expect(body.data.entries).toEqual(page.entries);
    expect(body.data.nextCursor).toBe(CURSOR);
    expect(getHistory.execute).toHaveBeenCalledWith(
      ASSET_ID,
      { limit: 30 },
      expect.objectContaining({ id: HTTP_USER_ID }),
    );
  });

  it('PUL-380 CA1: answers the month-end projection beside the asset', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history`)
      .expect(200);

    expect(
      assetHistoryResponseSchema.parse(res.body).data.monthEndProjection,
    ).toEqual({ month: 11, year: 2026, value: 8_000 });
  });

  it('PUL-380 CA7: answers null when nothing is left to come', async () => {
    getHistory.execute.mockImplementationOnce(() =>
      Promise.resolve({ ...page, monthEndProjection: null }),
    );

    const res = await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history`)
      .expect(200);

    expect(res.body.data).toHaveProperty('monthEndProjection', null);
    expect(
      assetHistoryResponseSchema.parse(res.body).data.monthEndProjection,
    ).toBeNull();
  });

  it('PUL-393 CA3: sends a transfer as a movement carrying its label', async () => {
    const transfer = {
      id: ASSET_ID,
      fromAssetId: ASSET_ID,
      toAssetId: null,
      amount: 600,
      transferredAt: '2026-11-12T09:00:00+00:00',
      isCreation: false,
      label: { kind: 'to' as const, name: null, nameStartsWithVowel: false },
    };
    const entry = {
      type: 'movement' as const,
      id: ASSET_ID,
      at: '2026-11-12T09:00:00.000Z',
      name: 'Virement vers un compte supprimé',
      effect: -600,
      supersededAt: null,
      transfer,
    };
    getHistory.execute.mockImplementationOnce(() =>
      Promise.resolve({ ...page, entries: [entry] }),
    );

    const res = await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history`)
      .expect(200);

    expect(assetHistoryResponseSchema.parse(res.body).data.entries).toEqual([
      entry,
    ]);
  });

  it('passes the limit and the cursor of the previous page', async () => {
    getHistory.execute.mockClear();

    await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history?limit=2&cursor=${CURSOR}`)
      .expect(200);

    expect(getHistory.execute).toHaveBeenCalledWith(
      ASSET_ID,
      { limit: 2, cursor: CURSOR },
      expect.anything(),
    );
  });

  it.each(['?cursor=abc', '?cursor=1.2.x', '?limit=0', '?limit=101'])(
    'answers 400 for the query "%s" and reads nothing',
    async (query) => {
      getHistory.execute.mockClear();

      const res = await request(app.getHttpServer())
        .get(`/api/v1/assets/${ASSET_ID}/history${query}`)
        .expect(400);

      expect(res.body.code).toBe('ERR_ZOD_VALIDATION_FAILED');
      expect(getHistory.execute).not.toHaveBeenCalled();
    },
  );

  it('answers 400 for a malformed id', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/assets/not-a-uuid/history')
      .expect(400);
  });

  it('CA15: answers 404 ERR_ASSET_NOT_FOUND for an archived or unknown asset', async () => {
    getHistory.execute.mockImplementationOnce(() =>
      Promise.reject(
        new BusinessException(ERROR_DEFINITIONS.ASSET_NOT_FOUND, {
          id: ASSET_ID,
        }),
      ),
    );

    const res = await request(app.getHttpServer())
      .get(`/api/v1/assets/${ASSET_ID}/history`)
      .expect(404);

    expect(res.body.code).toBe('ERR_ASSET_NOT_FOUND');
  });
});

describe('/api/v1/assets/transfers (PUL-393)', () => {
  const body = {
    fromAssetId: ASSET_ID,
    toAssetId: OTHER_ASSET_ID,
    amount: 600,
  };

  it('POST answers 201 with the transfer', async () => {
    createTransfer.execute.mockClear();

    const res = await request(app.getHttpServer())
      .post('/api/v1/assets/transfers')
      .send(body)
      .expect(201);

    expect(assetTransferResponseSchema.parse(res.body)).toEqual({
      success: true,
      data: transfer,
    });
    expect(createTransfer.execute).toHaveBeenCalledWith(
      body,
      expect.objectContaining({ id: HTTP_USER_ID }),
    );
  });

  it.each([
    ['an unknown key', { ...body, note: 'loyer' }],
    ['an amount of 0', { ...body, amount: 0 }],
    ['an account id that is not a UUID', { ...body, toAssetId: 'revolut' }],
    ['an instant without offset', { ...body, transferredAt: '2026-11-10' }],
  ])('POST answers 400 for %s and writes nothing', async (_, sent) => {
    createTransfer.execute.mockClear();

    const res = await request(app.getHttpServer())
      .post('/api/v1/assets/transfers')
      .send(sent)
      .expect(400);

    expect(res.body.code).toBe('ERR_ZOD_VALIDATION_FAILED');
    expect(createTransfer.execute).not.toHaveBeenCalled();
  });

  it('PATCH answers 200 with the transfer and passes a null instant through', async () => {
    updateTransfer.execute.mockClear();

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .send({ amount: 700, transferredAt: null })
      .expect(200);

    expect(assetTransferResponseSchema.parse(res.body).data).toEqual(transfer);
    expect(updateTransfer.execute).toHaveBeenCalledWith(
      TRANSFER_ID,
      { amount: 700, transferredAt: null },
      expect.anything(),
    );
  });

  it.each([
    ['an empty body', {}],
    ['an unknown key', { amount: 700, isCreation: true }],
  ])('PATCH answers 400 for %s', async (_, sent) => {
    updateTransfer.execute.mockClear();

    await request(app.getHttpServer())
      .patch(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .send(sent)
      .expect(400);

    expect(updateTransfer.execute).not.toHaveBeenCalled();
  });

  it('DELETE answers 200 like the deletion of an account', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .expect(200);

    expect(deleteResponseSchema.parse(res.body).success).toBe(true);
    expect(removeTransfer.execute).toHaveBeenCalledWith(
      TRANSFER_ID,
      expect.anything(),
    );
  });

  it('PATCH and DELETE answer 400 for an id that is not a UUID', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/assets/transfers/not-a-uuid')
      .send({ amount: 700 })
      .expect(400);
    await request(app.getHttpServer())
      .delete('/api/v1/assets/transfers/not-a-uuid')
      .expect(400);
  });
});

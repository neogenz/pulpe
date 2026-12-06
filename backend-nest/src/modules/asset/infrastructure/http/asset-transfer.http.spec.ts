import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  VersioningType,
} from '@nestjs/common';
import { APP_FILTER, APP_PIPE, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ZodValidationPipe } from 'nestjs-zod';
import { PinoLogger } from 'nestjs-pino';
import {
  assetDeleteResponseSchema,
  assetTransferResponseSchema,
} from 'pulpe-shared';
import { AssetController } from './asset.controller';
import { GetAssetHistoryUseCase } from '../../application/get-asset-history.use-case';
import { GetAssetBudgetImpactUseCase } from '../../application/get-asset-budget-impact.use-case';
import { GetNetWorthUseCase } from '../../application/get-net-worth.use-case';
import { CreateAssetUseCase } from '../../application/create-asset.use-case';
import { UpdateAssetUseCase } from '../../application/update-asset.use-case';
import { RemoveAssetUseCase } from '../../application/remove-asset.use-case';
import { RecordAssetSnapshotsUseCase } from '../../application/record-asset-snapshots.use-case';
import { DismissAssetSuggestionUseCase } from '../../application/dismiss-asset-suggestion.use-case';
import { CreateAssetTransferUseCase } from '../../application/create-asset-transfer.use-case';
import { UpdateAssetTransferUseCase } from '../../application/update-asset-transfer.use-case';
import { RemoveAssetTransferUseCase } from '../../application/remove-asset-transfer.use-case';
import { AssetMapper } from '../mappers/asset.mapper';
import type { AssetTransfer } from '../../domain/asset.entity';
import { GlobalExceptionFilter } from '@common/filters/global-exception.filter';
import { AuthGuard } from '@common/guards/auth.guard';

const COURANT = '00000000-0000-4000-8000-0000000000c0';
const REVOLUT = '00000000-0000-4000-8000-0000000000c1';
const TRANSFER_ID = '00000000-0000-4000-8000-0000000000f0';

class MockAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    req.user = {
      id: 'user-http-test',
      email: 'http-test@test.local',
      accessToken: 'mock-token',
      clientKey: Buffer.alloc(32, 0xab),
    };
    req.supabase = {};
    return true;
  }
}

const noop = () => {};
const mockLogger = {
  info: noop,
  error: noop,
  warn: noop,
  debug: noop,
  trace: noop,
  fatal: noop,
  setContext: noop,
} as unknown as PinoLogger;

const transfer: AssetTransfer = {
  id: TRANSFER_ID,
  fromAssetId: COURANT,
  toAssetId: REVOLUT,
  amount: 600,
  transferredAt: '2026-11-12T09:00:00+00:00',
  isCreation: false,
};
const create = { execute: mock(() => Promise.resolve(transfer)) };
const update = { execute: mock(() => Promise.resolve(transfer)) };
const remove = { execute: mock(() => Promise.resolve()) };

let app: INestApplication;

beforeAll(async () => {
  const unused = { useValue: {} };
  const moduleRef = await Test.createTestingModule({
    controllers: [AssetController],
    providers: [
      { provide: CreateAssetTransferUseCase, useValue: create },
      { provide: UpdateAssetTransferUseCase, useValue: update },
      { provide: RemoveAssetTransferUseCase, useValue: remove },
      { provide: GetAssetHistoryUseCase, ...unused },
      { provide: GetNetWorthUseCase, ...unused },
      { provide: GetAssetBudgetImpactUseCase, ...unused },
      { provide: CreateAssetUseCase, ...unused },
      { provide: UpdateAssetUseCase, ...unused },
      { provide: RemoveAssetUseCase, ...unused },
      { provide: RecordAssetSnapshotsUseCase, ...unused },
      { provide: DismissAssetSuggestionUseCase, ...unused },
      AssetMapper,
      { provide: APP_PIPE, useClass: ZodValidationPipe },
      {
        provide: APP_FILTER,
        useFactory: () => new GlobalExceptionFilter(mockLogger),
      },
      { provide: PinoLogger, useValue: mockLogger },
      Reflector,
    ],
  })
    .overrideGuard(AuthGuard)
    .useClass(MockAuthGuard)
    .compile();

  app = moduleRef.createNestApplication();
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');
  await app.init();
});

afterAll(async () => {
  await app?.close();
});

describe('/api/v1/assets/transfers (PUL-393)', () => {
  const body = { fromAssetId: COURANT, toAssetId: REVOLUT, amount: 600 };

  it('POST answers 201 with the transfer', async () => {
    create.execute.mockClear();

    const res = await request(app.getHttpServer())
      .post('/api/v1/assets/transfers')
      .send(body)
      .expect(201);

    expect(assetTransferResponseSchema.parse(res.body)).toEqual({
      success: true,
      data: transfer,
    });
    expect(create.execute).toHaveBeenCalledWith(
      body,
      expect.objectContaining({ id: 'user-http-test' }),
    );
  });

  it.each([
    ['an unknown key', { ...body, note: 'loyer' }],
    ['an amount of 0', { ...body, amount: 0 }],
    ['an account id that is not a UUID', { ...body, toAssetId: 'revolut' }],
    ['an instant without offset', { ...body, transferredAt: '2026-11-10' }],
  ])('POST answers 400 for %s and writes nothing', async (_, sent) => {
    create.execute.mockClear();

    const res = await request(app.getHttpServer())
      .post('/api/v1/assets/transfers')
      .send(sent)
      .expect(400);

    expect(res.body.code).toBe('ERR_ZOD_VALIDATION_FAILED');
    expect(create.execute).not.toHaveBeenCalled();
  });

  it('PATCH answers 200 with the transfer and passes a null instant through', async () => {
    update.execute.mockClear();

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .send({ amount: 700, transferredAt: null })
      .expect(200);

    expect(assetTransferResponseSchema.parse(res.body).data).toEqual(transfer);
    expect(update.execute).toHaveBeenCalledWith(
      TRANSFER_ID,
      { amount: 700, transferredAt: null },
      expect.anything(),
    );
  });

  it.each([
    ['an empty body', {}],
    ['an unknown key', { amount: 700, isCreation: true }],
  ])('PATCH answers 400 for %s', async (_, sent) => {
    update.execute.mockClear();

    await request(app.getHttpServer())
      .patch(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .send(sent)
      .expect(400);

    expect(update.execute).not.toHaveBeenCalled();
  });

  it('DELETE answers 200 like the deletion of an account', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/v1/assets/transfers/${TRANSFER_ID}`)
      .expect(200);

    expect(assetDeleteResponseSchema.parse(res.body).success).toBe(true);
    expect(remove.execute).toHaveBeenCalledWith(TRANSFER_ID, expect.anything());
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

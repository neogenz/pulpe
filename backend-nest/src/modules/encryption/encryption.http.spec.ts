import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
} from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { HTTP_USER_ID, httpApp } from '@/test/http-app';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { ALLOW_VAULT_BOOTSTRAP } from '@common/decorators/allow-vault-bootstrap.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { ChangePinUseCase } from './application/change-pin.use-case';
import { RecoverWithRecoveryKeyUseCase } from './application/recover-with-recovery-key.use-case';
import { RegenerateRecoveryKeyUseCase } from './application/regenerate-recovery-key.use-case';
import { SetupRecoveryKeyUseCase } from './application/setup-recovery-key.use-case';
import { ValidateUserKeyUseCase } from './application/validate-user-key.use-case';
import { AesGcmCryptoService } from './infrastructure/crypto/aes-gcm.crypto-service';
import { EncryptionController } from './infrastructure/http/encryption.controller';
import { SupabaseEncryptionKeyRepository } from './infrastructure/persistence/supabase-encryption-key.repository';

const KEY = 'ab'.repeat(32);
const OTHER_KEY = 'cd'.repeat(32);
const ALL_ZERO_KEY = '00'.repeat(32);
const RECOVERY_KEY = 'XXXX-YYYY-ZZZZ-1234';
const PIN = { clientKey: KEY };
const NEW_PIN = { oldClientKey: KEY, newClientKey: OTHER_KEY };
const RECOVERY = { recoveryKey: RECOVERY_KEY, newClientKey: OTHER_KEY };
const SUPABASE = { client: 'of the request' };
const TOKEN = 'mock-access-token';

const vaultStatus = {
  pinCodeConfigured: true,
  recoveryKeyConfigured: false,
  vaultCodeConfigured: true,
};
const salt = {
  salt: 'aabb00ff',
  kdfIterations: 600000,
  hasRecoveryKey: false,
};
const newPin = { keyCheck: 'key-check', recoveryKey: 'ABCD-EFGH-IJKL-MNOP' };

/** The buffers handed to a use case; the controller wipes them after the answer. */
let keyBuffers: Buffer[] = [];

/** Records its arguments with each key as the hex it holds during the call. */
const answering = <T>(value: T) => {
  const calls: unknown[][] = [];
  const execute = mock(async (...args: unknown[]) => {
    keyBuffers.push(...args.filter((arg) => Buffer.isBuffer(arg)));
    calls.push(
      args.map((arg) => (Buffer.isBuffer(arg) ? arg.toString('hex') : arg)),
    );
    return value;
  });
  return { execute, calls };
};

const getVaultStatus = answering(vaultStatus);
const getUserSalt = answering(salt);
const verifyRecoveryKey = answering(undefined);
const validateUserKey = answering(undefined);
const setupRecoveryKey = answering({ recoveryKey: RECOVERY_KEY });
const regenerateRecoveryKey = answering({ recoveryKey: RECOVERY_KEY });
const recover = answering(undefined);
const changePin = answering(newPin);
const useCases = [
  getVaultStatus,
  getUserSalt,
  verifyRecoveryKey,
  validateUserKey,
  setupRecoveryKey,
  regenerateRecoveryKey,
  recover,
  changePin,
];

let app: INestApplication;

beforeAll(async () => {
  app = await httpApp(EncryptionController, [
    {
      provide: SupabaseEncryptionKeyRepository,
      useValue: { getVaultStatus: getVaultStatus.execute },
    },
    {
      provide: AesGcmCryptoService,
      useValue: {
        getUserSalt: getUserSalt.execute,
        verifyRecoveryKey: verifyRecoveryKey.execute,
      },
    },
    { provide: AuthenticatedSupabaseProvider, useValue: { client: SUPABASE } },
    { provide: ValidateUserKeyUseCase, useValue: validateUserKey },
    { provide: SetupRecoveryKeyUseCase, useValue: setupRecoveryKey },
    { provide: RegenerateRecoveryKeyUseCase, useValue: regenerateRecoveryKey },
    { provide: RecoverWithRecoveryKeyUseCase, useValue: recover },
    { provide: ChangePinUseCase, useValue: changePin },
  ]);
});

afterAll(async () => {
  await app?.close();
});

beforeEach(() => {
  keyBuffers = [];
  for (const { calls } of useCases) calls.length = 0;
});

const post = (path: string, body: object = {}) =>
  request(app.getHttpServer()).post(`/api/v1/encryption/${path}`).send(body);

describe('Encryption HTTP pipeline', () => {
  it.each([
    ['vault-status', getVaultStatus, vaultStatus],
    ['salt', getUserSalt, salt],
  ])('GET %s answers 200 for the user', async (path, { calls }, expected) => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/encryption/${path}`)
      .expect(200);

    expect(res.body).toEqual(expected);
    expect(calls).toEqual([[HTTP_USER_ID]]);
  });

  it.each([
    ['validate-key', PIN, 204, {}, validateUserKey, [HTTP_USER_ID, KEY]],
    [
      'setup-recovery',
      {},
      201,
      { recoveryKey: RECOVERY_KEY },
      setupRecoveryKey,
      [HTTP_USER_ID, KEY, SUPABASE],
    ],
    [
      'regenerate-recovery',
      {},
      201,
      { recoveryKey: RECOVERY_KEY },
      regenerateRecoveryKey,
      [HTTP_USER_ID, KEY],
    ],
    [
      'recover',
      RECOVERY,
      200,
      { success: true },
      recover,
      [HTTP_USER_ID, RECOVERY_KEY, OTHER_KEY, SUPABASE, TOKEN],
    ],
    [
      'verify-recovery-key',
      { recoveryKey: RECOVERY_KEY },
      204,
      {},
      verifyRecoveryKey,
      [HTTP_USER_ID, RECOVERY_KEY],
    ],
    [
      'change-pin',
      NEW_PIN,
      200,
      newPin,
      changePin,
      [HTTP_USER_ID, KEY, OTHER_KEY, SUPABASE, TOKEN],
    ],
  ])(
    'POST %s passes the user and the keys, and answers',
    async (path, body, status, expected, { calls }, args) => {
      const res = await post(path, body).expect(status);

      expect(res.body).toEqual(expected);
      expect(calls).toEqual([args]);
    },
  );

  it.each([
    ['validate-key', PIN, 1],
    ['recover', RECOVERY, 1],
    ['change-pin', NEW_PIN, 2],
  ])('POST %s wipes the keys once answered', async (path, body, count) => {
    await post(path, body);

    expect(keyBuffers).toEqual(Array(count).fill(Buffer.alloc(32)));
  });

  it.each([
    ['validate-key', {}],
    ['validate-key', { clientKey: 123 }],
    ['validate-key', { clientKey: 'not-valid-hex' }],
    ['validate-key', { clientKey: 'ab'.repeat(31) }],
    ['validate-key', { clientKey: `${KEY}ab` }],
    ['change-pin', {}],
    ['change-pin', { newClientKey: OTHER_KEY }],
    ['change-pin', { oldClientKey: KEY }],
    ['change-pin', { ...NEW_PIN, oldClientKey: 'not-hex' }],
    ['change-pin', { ...NEW_PIN, newClientKey: 'not-hex' }],
    ['recover', { newClientKey: OTHER_KEY }],
    ['recover', { recoveryKey: RECOVERY_KEY }],
    ['recover', { ...RECOVERY, newClientKey: 'not-hex' }],
    ['verify-recovery-key', {}],
  ])('POST %s refuses the malformed body %j', async (path, body) => {
    const res = await post(path, body).expect(400);

    expect(res.body).toMatchObject({
      code: 'ERR_ZOD_VALIDATION_FAILED',
      error: 'ZodValidationException',
    });
    expect(useCases.flatMap(({ calls }) => calls)).toEqual([]);
  });

  it.each([
    ['validate-key', { clientKey: ALL_ZERO_KEY }],
    ['recover', { ...RECOVERY, newClientKey: ALL_ZERO_KEY }],
    ['change-pin', { ...NEW_PIN, oldClientKey: ALL_ZERO_KEY }],
    ['change-pin', { ...NEW_PIN, newClientKey: ALL_ZERO_KEY }],
  ])('POST %s refuses an all-zero key: %j', async (path, body) => {
    const res = await post(path, body).expect(400);

    expect(res.body).toMatchObject({
      success: false,
      statusCode: 400,
      code: 'ERR_AUTH_CLIENT_KEY_INVALID',
      path: `/api/v1/encryption/${path}`,
      method: 'POST',
      timestamp: expect.any(String),
    });
    expect(useCases.flatMap(({ calls }) => calls)).toEqual([]);
  });

  it.each(['', '   '])(
    'POST recover refuses the recovery key %j',
    async (recoveryKey) => {
      const res = await post('recover', {
        recoveryKey,
        newClientKey: KEY,
      }).expect(400);

      expect(res.body.code).toBe('ERR_RECOVERY_KEY_INVALID');
      expect(recover.calls).toEqual([]);
    },
  );

  it.each([
    ['validate-key', PIN, validateUserKey, 'ENCRYPTION_KEY_CHECK_FAILED', 400],
    ['change-pin', NEW_PIN, changePin, 'ENCRYPTION_KEY_CHECK_FAILED', 400],
    ['change-pin', NEW_PIN, changePin, 'ENCRYPTION_SAME_KEY', 400],
    ['change-pin', NEW_PIN, changePin, 'ENCRYPTION_REKEY_PARTIAL_FAILURE', 500],
    ['recover', RECOVERY, recover, 'RECOVERY_KEY_INVALID', 400],
    [
      'verify-recovery-key',
      { recoveryKey: RECOVERY_KEY },
      verifyRecoveryKey,
      'RECOVERY_KEY_INVALID',
      400,
    ],
  ] as const)(
    'POST %s answers the refusal of its use case (%#)',
    async (path, body, { execute }, definition, status) => {
      execute.mockRejectedValueOnce(
        new BusinessException(ERROR_DEFINITIONS[definition]),
      );

      const res = await post(path, body).expect(status);

      expect(res.body.code).toBe(`ERR_${definition}`);
    },
  );

  it('lets setup-recovery run before the vault has a key check', () => {
    expect(
      Reflect.getMetadata(
        ALLOW_VAULT_BOOTSTRAP,
        EncryptionController.prototype.setupRecovery,
      ),
    ).toBe(true);
  });
});

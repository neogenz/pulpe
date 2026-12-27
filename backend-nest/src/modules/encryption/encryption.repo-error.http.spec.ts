import { afterEach, describe, expect, it } from 'bun:test';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getLoggerToken } from 'nestjs-pino';
import request from 'supertest';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { HTTP_USER_ID, httpApp } from '@/test/http-app';
import {
  createMockConfigService,
  createMockPinoLogger,
} from '@/test/test-mocks';
import { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ChangePinUseCase } from './application/change-pin.use-case';
import { RecoverWithRecoveryKeyUseCase } from './application/recover-with-recovery-key.use-case';
import { RegenerateRecoveryKeyUseCase } from './application/regenerate-recovery-key.use-case';
import { SetupRecoveryKeyUseCase } from './application/setup-recovery-key.use-case';
import { ValidateUserKeyUseCase } from './application/validate-user-key.use-case';
import { AesGcmCryptoService } from './infrastructure/crypto/aes-gcm.crypto-service';
import { EncryptionController } from './infrastructure/http/encryption.controller';
import { SupabaseEncryptionKeyRepository } from './infrastructure/persistence/supabase-encryption-key.repository';

const CLIENT_KEY = 'ab'.repeat(32);
const DB_CODE = 'XX000';
const DB_MESSAGE = 'connection refused at host XYZ';
const VAULT = {
  salt: 'aabbccddeeff00112233445566778899',
  wrapped_dek: null,
  key_check: null as string | null,
};
const config = createMockConfigService({
  ENCRYPTION_MASTER_KEY: '11'.repeat(32),
});

let app: INestApplication | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** Sends one request to the real use cases and repository; `answers` are those of the key store, in order. */
async function send(
  method: 'get' | 'post',
  path: string,
  body: object,
  answers: Parameters<typeof query>[0][],
) {
  const { client } = fakeSupabase({ user_encryption_key: answers.map(query) });
  const useCases = [
    ValidateUserKeyUseCase,
    SetupRecoveryKeyUseCase,
    RegenerateRecoveryKeyUseCase,
    RecoverWithRecoveryKeyUseCase,
    ChangePinUseCase,
  ];
  app = await httpApp(EncryptionController, [
    AesGcmCryptoService,
    SupabaseEncryptionKeyRepository,
    ...useCases,
    ...[AesGcmCryptoService, ...useCases].map(({ name }) => ({
      provide: getLoggerToken(name),
      useValue: createMockPinoLogger(),
    })),
    { provide: RevokeConnectionUseCase, useValue: {} },
    {
      provide: SupabaseService,
      useValue: { getServiceRoleClient: () => client },
    },
    // No encrypted amount yet, so a recovery key may still be set up.
    {
      provide: AuthenticatedSupabaseProvider,
      useValue: { client: { from: () => query().builder } },
    },
    { provide: ConfigService, useValue: config },
  ]);
  return request(app.getHttpServer())
    [method](`/api/v1/encryption/${path}`)
    .send(body);
}

/** The vault of a user whose PIN is `CLIENT_KEY`. */
async function configuredVault() {
  const crypto = new AesGcmCryptoService(createMockPinoLogger(), config, {
    findSaltByUserId: async () => VAULT,
  } as unknown as SupabaseEncryptionKeyRepository);
  const dek = await crypto.getUserDEK(
    HTTP_USER_ID,
    Buffer.from(CLIENT_KEY, 'hex'),
  );
  return row({ ...VAULT, key_check: crypto.generateKeyCheck(dek) });
}

describe('Encryption HTTP pipeline over a failing key store', () => {
  const dbFailure = pgError(DB_CODE, DB_MESSAGE);

  it.each([
    ['get', 'vault-status', {}, [dbFailure]],
    ['get', 'salt', {}, [dbFailure]],
    ['post', 'validate-key', { clientKey: CLIENT_KEY }, [dbFailure]],
    ['post', 'setup-recovery', {}, [row(VAULT), dbFailure]],
    ['post', 'regenerate-recovery', {}, [dbFailure]],
  ] as const)(
    '%s %s answers a 500 that says nothing of the database',
    async (method, path, body, answers) => {
      const res = await send(method, path, body, [...answers]);

      expect(res.status).toBe(500);
      // `context.userId` is the caller's own id, part of every error answer.
      expect(Object.keys(res.body).sort()).toEqual([
        'code',
        'context',
        'error',
        'message',
        'method',
        'path',
        'statusCode',
        'success',
        'timestamp',
      ]);
      expect(res.body).toMatchObject({
        success: false,
        statusCode: 500,
        code: 'ERR_ENCRYPTION_REPOSITORY_FAILURE',
        message: 'Encryption key store unavailable',
        error: 'BusinessException',
      });
      expect(JSON.stringify(res.body)).not.toMatch(
        new RegExp(
          `${DB_CODE}|${DB_MESSAGE}|findSaltByUserId|findByUserId|getVaultStatus|updateWrappedDEK`,
        ),
      );
    },
  );

  it('validate-key answers 400 while the vault has no key check', async () => {
    const res = await send('post', 'validate-key', { clientKey: CLIENT_KEY }, [
      row(VAULT),
    ]);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('ERR_ENCRYPTION_KEY_CHECK_FAILED');
  });

  it.each([
    [
      'setup-recovery',
      async () => [row(VAULT), row({ user_id: HTTP_USER_ID })],
    ],
    [
      'regenerate-recovery',
      async () => {
        const vault = await configuredVault();
        return [vault, vault, row(null)];
      },
    ],
  ])('%s answers 201 with a formatted recovery key', async (path, answers) => {
    const res = await send('post', path, {}, await answers());

    expect(res.status).toBe(201);
    expect(res.body.recoveryKey).toMatch(/^[A-Z2-7]{4}(-[A-Z2-7]{4})+$/);
  });
});

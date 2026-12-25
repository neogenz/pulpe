import { describe, expect, it, mock } from 'bun:test';
import type { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import type { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { createMockPinoLogger } from '@/test/test-mocks';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { RecoverWithRecoveryKeyUseCase } from './recover-with-recovery-key.use-case';

const NEW_KEY = Buffer.alloc(32, 0xab);
const SUPABASE = {} as AuthenticatedSupabaseClient;

function build(recoverWithKey: () => Promise<void>) {
  const crypto = { recoverWithKey: mock(recoverWithKey) };
  const agents = { revokeAll: mock(async () => {}) };
  const logger = createMockPinoLogger();
  const useCase = new RecoverWithRecoveryKeyUseCase(
    crypto as unknown as AesGcmCryptoService,
    agents as unknown as RevokeConnectionUseCase,
    logger,
  );
  const execute = () =>
    useCase.execute('user-1', 'AAAA-BBBB', NEW_KEY, SUPABASE, 'jwt');
  return { execute, crypto, agents, logger };
}

describe('RecoverWithRecoveryKeyUseCase', () => {
  it('re-encrypts the vault, then revokes the agents that hold the old key', async () => {
    const { execute, crypto, agents, logger } = build(async () => {});

    await execute();

    expect(crypto.recoverWithKey.mock.calls as unknown[]).toEqual([
      ['user-1', 'AAAA-BBBB', NEW_KEY, SUPABASE],
    ]);
    expect(agents.revokeAll).toHaveBeenCalledWith('user-1', 'jwt');
    expect(logger.info).toHaveBeenCalledWith(
      { userId: 'user-1', operation: 'recovery.complete' },
      'Account recovered with recovery key',
    );
  });

  const refused = new BusinessException(ERROR_DEFINITIONS.RECOVERY_KEY_INVALID);

  it.each([
    ['a business error as it is', refused, refused],
    [
      'any other error as a failed re-encryption',
      new Error('some unrelated DB failure'),
      {
        code: 'ERR_ENCRYPTION_REKEY_FAILED',
        cause: { message: 'some unrelated DB failure' },
      },
    ],
  ])('answers %s and keeps the agents', async (_, thrown, expected) => {
    const { execute, agents, logger } = build(async () => {
      throw thrown;
    });

    await expect(execute()).rejects.toMatchObject(expected);
    expect(agents.revokeAll).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});

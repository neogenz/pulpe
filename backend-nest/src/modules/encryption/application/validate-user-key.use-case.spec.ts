import { describe, expect, it, mock } from 'bun:test';
import type { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import { createMockPinoLogger } from '@/test/test-mocks';
import { ValidateUserKeyUseCase } from './validate-user-key.use-case';

const KEY = Buffer.alloc(32, 0xab);

function build(isValid: boolean) {
  const verifyExistingKeyCheck = mock(async () => isValid);
  const logger = createMockPinoLogger();
  const useCase = new ValidateUserKeyUseCase(
    { verifyExistingKeyCheck } as unknown as AesGcmCryptoService,
    logger,
  );
  return { useCase, verifyExistingKeyCheck, logger };
}

describe('ValidateUserKeyUseCase', () => {
  it('accepts the key that opens the vault of the user', async () => {
    const { useCase, verifyExistingKeyCheck, logger } = build(true);

    await useCase.execute('user-1', KEY);

    expect(verifyExistingKeyCheck.mock.calls as unknown[]).toEqual([
      ['user-1', KEY],
    ]);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('refuses any other key and warns', async () => {
    const { useCase, logger } = build(false);

    await expect(useCase.execute('user-1', KEY)).rejects.toMatchObject({
      code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED',
    });
    expect(logger.warn).toHaveBeenCalledWith(
      { userId: 'user-1', operation: 'validate_key.failed' },
      'Client key verification failed',
    );
  });
});

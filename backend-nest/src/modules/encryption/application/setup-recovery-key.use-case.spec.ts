import { expect, it, mock } from 'bun:test';
import type { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { createMockPinoLogger } from '@/test/test-mocks';
import { SetupRecoveryKeyUseCase } from './setup-recovery-key.use-case';

it('SetupRecoveryKeyUseCase answers the formatted key and logs its creation without it', async () => {
  const createRecoveryKey = mock(async () => ({ formatted: 'XXXX-1234' }));
  const logger = createMockPinoLogger();
  const useCase = new SetupRecoveryKeyUseCase(
    { createRecoveryKey } as unknown as AesGcmCryptoService,
    logger,
  );

  expect(
    await useCase.execute(
      'user-1',
      Buffer.alloc(32, 0xab),
      {} as AuthenticatedSupabaseClient,
    ),
  ).toEqual({ recoveryKey: 'XXXX-1234' });
  expect(logger.info.mock.calls).toEqual([
    [
      { userId: 'user-1', operation: 'recovery_key.create' },
      'Recovery key created',
    ],
  ]);
});

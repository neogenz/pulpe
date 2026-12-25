import { describe, expect, it, mock } from 'bun:test';
import type { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import type { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { createMockPinoLogger } from '@/test/test-mocks';
import { ChangePinUseCase } from './change-pin.use-case';

const OLD_KEY = Buffer.alloc(32, 0xab);
const NEW_KEY = Buffer.alloc(32, 0xcd);
const SUPABASE = {} as AuthenticatedSupabaseClient;

function build(changePinRekey: () => Promise<unknown>) {
  const crypto = { changePinRekey: mock(changePinRekey) };
  const agents = { revokeAll: mock(async () => {}) };
  const logger = createMockPinoLogger();
  const useCase = new ChangePinUseCase(
    crypto as unknown as AesGcmCryptoService,
    agents as unknown as RevokeConnectionUseCase,
    logger,
  );
  const execute = () =>
    useCase.execute('user-1', OLD_KEY, NEW_KEY, SUPABASE, 'jwt');
  return { execute, crypto, agents, logger };
}

describe('ChangePinUseCase', () => {
  it('re-encrypts the vault, then revokes the agents that hold the old key', async () => {
    const rekeyed = { keyCheck: 'new-key-check', recoveryKey: 'AAAA-1234' };
    const { execute, crypto, agents, logger } = build(async () => rekeyed);

    expect(await execute()).toEqual(rekeyed as never);
    expect(crypto.changePinRekey.mock.calls as unknown[]).toEqual([
      ['user-1', OLD_KEY, NEW_KEY, SUPABASE],
    ]);
    expect(agents.revokeAll).toHaveBeenCalledWith('user-1', 'jwt');
    expect(logger.info).toHaveBeenCalledWith(
      {
        userId: 'user-1',
        operation: 'pin_change.complete',
        recoveryKeyRegenerated: true,
      },
      'PIN changed and data re-encrypted',
    );
  });

  it('keeps the agents when the re-encryption fails', async () => {
    const { execute, agents, logger } = build(async () => {
      throw new Error('rekey failed');
    });

    await expect(execute()).rejects.toThrow('rekey failed');
    expect(agents.revokeAll).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});

import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import { CacheService } from '@modules/cache/cache.service';
import { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import {
  REVOKE_AGENT_CONNECTIONS_PORT,
  type RevokeAgentConnectionsPort,
} from '@modules/mcp/domain/ports/revoke-agent-connections.port';

@Injectable()
export class RecoverWithRecoveryKeyUseCase {
  constructor(
    private readonly cryptoService: AesGcmCryptoService,
    private readonly cacheService: CacheService,
    @Inject(REVOKE_AGENT_CONNECTIONS_PORT)
    private readonly agentConnections: RevokeAgentConnectionsPort,
    @InjectPinoLogger(RecoverWithRecoveryKeyUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    userId: string,
    recoveryKey: string,
    newClientKey: Buffer,
    supabase: AuthenticatedSupabaseClient,
    accessToken: string,
  ): Promise<void> {
    try {
      await this.cryptoService
        .recoverWithKey(userId, recoveryKey, newClientKey, supabase)
        // For up to 30 s, a device still on the old PIN would be served budgets
        // from the cache. Also on failure: the key may have changed before it.
        .finally(() => this.cacheService.invalidateForUser(userId));
    } catch (error) {
      if (error instanceof BusinessException) {
        throw error;
      }
      throw new BusinessException(
        ERROR_DEFINITIONS.ENCRYPTION_REKEY_FAILED,
        undefined,
        { userId, operation: 'recovery.failed' },
        { cause: error },
      );
    }

    // Agents hold wrapped copies of the old key: dead after the rekey.
    await this.agentConnections.revokeAll(userId, accessToken);

    this.logger.info(
      { userId, operation: 'recovery.complete' },
      'Account recovered with recovery key',
    );
  }
}

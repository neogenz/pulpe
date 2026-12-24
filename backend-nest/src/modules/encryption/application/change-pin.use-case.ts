import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { EncryptionChangePinResponse } from 'pulpe-shared';
import { AesGcmCryptoService } from '../infrastructure/crypto/aes-gcm.crypto-service';
import { RevokeConnectionUseCase } from '@modules/mcp/application/revoke-connection.use-case';

@Injectable()
export class ChangePinUseCase {
  constructor(
    private readonly cryptoService: AesGcmCryptoService,
    private readonly agentConnections: RevokeConnectionUseCase,
    @InjectPinoLogger(ChangePinUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    userId: string,
    oldClientKey: Buffer,
    newClientKey: Buffer,
    supabase: AuthenticatedSupabaseClient,
    accessToken: string,
  ): Promise<EncryptionChangePinResponse> {
    const result = await this.cryptoService.changePinRekey(
      userId,
      oldClientKey,
      newClientKey,
      supabase,
    );
    // Agents hold wrapped copies of the old key: dead after the rekey.
    await this.agentConnections.revokeAll(userId, accessToken);

    this.logger.info(
      {
        userId,
        operation: 'pin_change.complete',
        recoveryKeyRegenerated: true,
      },
      'PIN changed and data re-encrypted',
    );

    return result;
  }
}

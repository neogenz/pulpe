import { Inject, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import type { McpAccessMode } from 'pulpe-shared';
import {
  OAUTH_AUTHORIZATION_PORT,
  type OAuthAuthorizationPort,
} from '../domain/ports/oauth-authorization.port';

/**
 * Records the grant before telling the authorization server: if the row
 * cannot be written, the client never receives a code.
 */
@Injectable()
export class ApproveConnectionUseCase {
  constructor(
    @Inject(OAUTH_AUTHORIZATION_PORT)
    private readonly authorizations: OAuthAuthorizationPort,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  /** @returns the URL the browser must be sent back to (carries the code). */
  async execute(
    authorizationId: string,
    mode: McpAccessMode,
    user: AuthenticatedUser,
  ): Promise<string> {
    const { clientId, clientName } =
      await this.authorizations.getDetails(authorizationId);
    return this.authorizations.approve(authorizationId, user.accessToken, {
      userId: user.id,
      clientId,
      clientName,
      mode,
      // `AuthGuard` proved this key against the vault.
      wrappedClientKey: this.encryption.wrapSecret(user.clientKey),
    });
  }
}

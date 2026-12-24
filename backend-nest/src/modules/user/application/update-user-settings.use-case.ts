import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { isAccountOffered } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '../domain/ports/user-repository.port';
import type {
  UpdateUserSettingsInput,
  UserSettings,
} from '../domain/user.entity';

@Injectable()
export class UpdateUserSettingsUseCase {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly repo: UserRepositoryPort,
    @InjectPinoLogger(UpdateUserSettingsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    patch: UpdateUserSettingsInput,
    user: AuthenticatedUser,
  ): Promise<UserSettings> {
    await this.assertDefaultAccountOffered(patch.defaultAccountId, user.id);
    const settings = await this.repo.updateSettings(user.id, patch);
    this.logger.info(
      { userId: user.id, operation: 'user.updateSettings' },
      'User settings updated',
    );
    return settings;
  }

  /**
   * A separated account is refused with a 400: the default account is the
   * budget's. An archived or unknown id is left to the repository's 404.
   */
  private async assertDefaultAccountOffered(
    accountId: string | null | undefined,
    userId: string,
  ): Promise<void> {
    if (!accountId) return;
    const accounts = await this.repo.findSideAccounts();
    const account = accounts.find((a) => a.id === accountId);
    if (
      account &&
      !account.archivedAt &&
      !isAccountOffered(accounts, { list: 'defaultAccount' }, accountId)
    ) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
        { rule: 'a separated account cannot be the default account' },
        { operation: 'user.updateDefaultAccount', userId },
      );
    }
  }
}

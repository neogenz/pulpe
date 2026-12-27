import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { isAccountOffered } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { SupabaseUserRepository } from '../infrastructure/persistence/supabase-user.repository';
import type { UpdateUserSettings, UserSettings } from '../domain/user.entity';

@Injectable()
export class UpdateUserSettingsUseCase {
  constructor(
    private readonly repo: SupabaseUserRepository,
    @InjectPinoLogger(UpdateUserSettingsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    patch: UpdateUserSettings,
    user: AuthenticatedUser,
  ): Promise<UserSettings> {
    await this.assertDefaultAccountOffered(patch.defaultAccountId);
    const settings = await this.repo.updateSettings(user.id, patch);
    this.logger.info(
      { userId: user.id, operation: 'user.updateSettings' },
      'User settings updated',
    );
    return settings;
  }

  /**
   * An archived or unknown account is a 404, like the asset routes. A separated
   * one is a 400: the default account is the budget's.
   */
  private async assertDefaultAccountOffered(
    accountId: string | null | undefined,
  ): Promise<void> {
    if (!accountId) return;
    const accounts = await this.repo.findSideAccounts();
    const context = { operation: 'user.updateDefaultAccount' };
    if (!accounts.some((a) => a.id === accountId && !a.archivedAt)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_NOT_FOUND,
        { id: accountId },
        context,
      );
    }
    if (!isAccountOffered(accounts, { list: 'defaultAccount' }, accountId)) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
        { rule: 'a separated account cannot be the default account' },
        context,
      );
    }
  }
}

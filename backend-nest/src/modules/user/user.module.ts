import { Module } from '@nestjs/common';
import { McpRevocationModule } from '@modules/mcp/mcp-revocation.module';
import { UserController } from './infrastructure/http/user.controller';
import { SupabaseUserRepository } from './infrastructure/persistence/supabase-user.repository';
import { GetUserProfileUseCase } from './application/get-user-profile.use-case';
import { UpdateUserProfileUseCase } from './application/update-user-profile.use-case';
import { UpdateUserSettingsUseCase } from './application/update-user-settings.use-case';
import { ScheduleAccountDeletionUseCase } from './application/schedule-account-deletion.use-case';

@Module({
  imports: [McpRevocationModule],
  controllers: [UserController],
  providers: [
    GetUserProfileUseCase,
    UpdateUserProfileUseCase,
    UpdateUserSettingsUseCase,
    ScheduleAccountDeletionUseCase,
    SupabaseUserRepository,
  ],
  exports: [SupabaseUserRepository],
})
export class UserModule {}

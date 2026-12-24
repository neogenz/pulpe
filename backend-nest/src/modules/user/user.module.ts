import { Module } from '@nestjs/common';
import { McpRevocationModule } from '@modules/mcp/mcp-revocation.module';
import { UserController } from './infrastructure/http/user.controller';
import { SupabaseUserRepository } from './infrastructure/persistence/supabase-user.repository';
import { GetUserProfileUseCase } from './application/get-user-profile.use-case';
import { UpdateUserProfileUseCase } from './application/update-user-profile.use-case';
import { GetUserSettingsUseCase } from './application/get-user-settings.use-case';
import { UpdateUserSettingsUseCase } from './application/update-user-settings.use-case';
import { ScheduleAccountDeletionUseCase } from './application/schedule-account-deletion.use-case';

@Module({
  imports: [McpRevocationModule],
  controllers: [UserController],
  providers: [
    GetUserProfileUseCase,
    UpdateUserProfileUseCase,
    GetUserSettingsUseCase,
    UpdateUserSettingsUseCase,
    ScheduleAccountDeletionUseCase,
    SupabaseUserRepository,
  ],
  // Le module objectif lit la devise du compte pour proposer une origine de
  // retrait dans la bonne unité (PUL-329).
  exports: [SupabaseUserRepository],
})
export class UserModule {}

import { Module } from '@nestjs/common';
import { CleanupExpiredDeletionsUseCase } from './application/cleanup-expired-deletions.use-case';
import { SupabaseAccountDeletionRepository } from './infrastructure/persistence/supabase-account-deletion.repository';
import { HttpPostHogPersonDeletionAdapter } from './infrastructure/posthog/http-posthog-person-deletion.adapter';
import { HttpLinearIssueDeletionAdapter } from './infrastructure/linear/http-linear-issue-deletion.adapter';
import { AccountDeletionCron } from './infrastructure/scheduler/account-deletion.cron';

@Module({
  providers: [
    CleanupExpiredDeletionsUseCase,
    AccountDeletionCron,
    SupabaseAccountDeletionRepository,
    HttpPostHogPersonDeletionAdapter,
    HttpLinearIssueDeletionAdapter,
  ],
  exports: [],
})
export class AccountDeletionModule {}

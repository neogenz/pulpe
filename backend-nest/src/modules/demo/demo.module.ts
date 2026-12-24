import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { BudgetTemplateModule } from '@modules/budget-template/budget-template.module';
import { DevOnlyGuard } from '@common/guards/dev-only.guard';
import { DemoController } from './infrastructure/http/demo.controller';
import { SupabaseDemoRepository } from './infrastructure/persistence/supabase-demo.repository';
import { SupabaseDemoCredentialsAdapter } from './infrastructure/auth/supabase-demo-credentials.adapter';
import { DemoCleanupCron } from './infrastructure/scheduler/demo-cleanup.cron';
import { CreateDemoSessionUseCase } from './application/create-demo-session.use-case';
import { GenerateDemoDataUseCase } from './application/generate-demo-data.use-case';
import { CleanupExpiredDemoUsersUseCase } from './application/cleanup-expired-demo-users.use-case';
import { CleanupDemoUsersByAgeUseCase } from './application/cleanup-demo-users-by-age.use-case';

@Module({
  imports: [BudgetTemplateModule, BudgetModule],
  controllers: [DemoController],
  providers: [
    CreateDemoSessionUseCase,
    GenerateDemoDataUseCase,
    CleanupExpiredDemoUsersUseCase,
    CleanupDemoUsersByAgeUseCase,
    DemoCleanupCron,
    DevOnlyGuard,
    SupabaseDemoCredentialsAdapter,
    SupabaseDemoRepository,
  ],
  exports: [CreateDemoSessionUseCase, CleanupDemoUsersByAgeUseCase],
})
export class DemoModule {}

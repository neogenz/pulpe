import { Module } from '@nestjs/common';
import { TurnstileService } from '@common/services/turnstile.service';
import { BudgetModule } from '@modules/budget/budget.module';
import { DemoController } from './infrastructure/http/demo.controller';
import { SupabaseDemoRepository } from './infrastructure/persistence/supabase-demo.repository';
import { SupabaseDemoCredentialsAdapter } from './infrastructure/auth/supabase-demo-credentials.adapter';
import { DemoCleanupCron } from './infrastructure/scheduler/demo-cleanup.cron';
import { CreateDemoSessionUseCase } from './application/create-demo-session.use-case';
import { GenerateDemoDataUseCase } from './application/generate-demo-data.use-case';
import { CleanupExpiredDemoUsersUseCase } from './application/cleanup-expired-demo-users.use-case';

@Module({
  imports: [BudgetModule],
  controllers: [DemoController],
  providers: [
    CreateDemoSessionUseCase,
    GenerateDemoDataUseCase,
    CleanupExpiredDemoUsersUseCase,
    DemoCleanupCron,
    SupabaseDemoCredentialsAdapter,
    SupabaseDemoRepository,
    TurnstileService,
  ],
})
export class DemoModule {}

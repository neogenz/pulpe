import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { SupabaseModule } from '@modules/supabase/supabase.module';
import { RECONCILIATION_STATE_REPOSITORY } from './domain/ports/reconciliation-state-repository.port';
import { ReconciliationController } from './infrastructure/http/reconciliation.controller';
import { SupabaseReconciliationStateRepository } from './infrastructure/persistence/supabase-reconciliation-state.repository';
import { GetReconciliationContextUseCase } from './application/get-reconciliation-context.use-case';
import { UpdateReconciliationStateUseCase } from './application/update-reconciliation-state.use-case';

@Module({
  imports: [BudgetModule, SupabaseModule],
  controllers: [ReconciliationController],
  providers: [
    GetReconciliationContextUseCase,
    UpdateReconciliationStateUseCase,
    {
      provide: RECONCILIATION_STATE_REPOSITORY,
      useClass: SupabaseReconciliationStateRepository,
    },
  ],
})
export class ReconciliationModule {}

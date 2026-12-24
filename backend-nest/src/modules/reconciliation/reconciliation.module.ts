import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { ReconciliationController } from './infrastructure/http/reconciliation.controller';

@Module({
  imports: [BudgetModule],
  controllers: [ReconciliationController],
})
export class ReconciliationModule {}

import { Module } from '@nestjs/common';
import { EncryptionModule } from '@modules/encryption/encryption.module';
import { createInfoLoggerProvider } from '@common/logger';
import { BudgetController } from './infrastructure/http/budget.controller';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import { BudgetMapper } from './infrastructure/mappers/budget.mapper';
import { BUDGET_REPOSITORY } from './domain/ports/budget-repository.port';
import {
  BUDGET_RECALCULATION_PORT,
  BUDGET_PRECOMPUTED_RECALCULATION_PORT,
} from './domain/ports/budget-recalculation.port';
import { BUDGET_AVAILABLE_PREVIEW_PORT } from './domain/ports/budget-available-preview.port';
import { BUDGET_PERIOD_LOOKUP_PORT } from './domain/ports/budget-period-lookup.port';
import { HasBudgetsUseCase } from './application/has-budgets.use-case';
import { FindAllBudgetsUseCase } from './application/find-all-budgets.use-case';
import { FindAllSparseBudgetsUseCase } from './application/find-all-sparse-budgets.use-case';
import { ExportAllBudgetsUseCase } from './application/export-all-budgets.use-case';
import { CreateBudgetUseCase } from './application/create-budget.use-case';
import { GenerateBudgetsUseCase } from './application/generate-budgets.use-case';
import { FindBudgetUseCase } from './application/find-budget.use-case';
import { FindBudgetWithDetailsUseCase } from './application/find-budget-with-details.use-case';
import { ListEarlierSeparatedMovementsUseCase } from './application/list-earlier-separated-movements.use-case';
import { UpdateBudgetUseCase } from './application/update-budget.use-case';
import { RemoveBudgetUseCase } from './application/remove-budget.use-case';
import { GetBudgetDeletionImpactUseCase } from './application/get-budget-deletion-impact.use-case';
import { RecalculateBudgetBalancesUseCase } from './application/recalculate-budget-balances.use-case';
import { ResolveNextMonthBudgetUseCase } from './application/resolve-next-month-budget.use-case';
import { EnsureBudgetsForPeriodsUseCase } from './application/ensure-budgets-for-periods.use-case';
import { BUDGET_PROVISIONING_PORT } from './domain/ports/budget-provisioning.port';
import { SAVINGS_GOAL_HORIZON_PORT } from './domain/ports/savings-goal-horizon.port';
import { BUDGET_MONTH_READ_PORT } from './domain/ports/budget-month-read.port';
import { ReadBudgetMonthUseCase } from './application/read-budget-month.use-case';
import { BUDGET_WRITE_PORT } from './domain/ports/budget-write.port';
import { WriteBudgetsInProcessUseCase } from './application/write-budgets-in-process.use-case';

@Module({
  imports: [EncryptionModule],
  controllers: [BudgetController],
  providers: [
    HasBudgetsUseCase,
    FindAllBudgetsUseCase,
    FindAllSparseBudgetsUseCase,
    ExportAllBudgetsUseCase,
    CreateBudgetUseCase,
    GenerateBudgetsUseCase,
    FindBudgetUseCase,
    FindBudgetWithDetailsUseCase,
    ListEarlierSeparatedMovementsUseCase,
    UpdateBudgetUseCase,
    RemoveBudgetUseCase,
    GetBudgetDeletionImpactUseCase,
    RecalculateBudgetBalancesUseCase,
    ResolveNextMonthBudgetUseCase,
    EnsureBudgetsForPeriodsUseCase,
    ReadBudgetMonthUseCase,
    WriteBudgetsInProcessUseCase,
    SupabaseBudgetRepository,
    { provide: BUDGET_REPOSITORY, useExisting: SupabaseBudgetRepository },
    {
      provide: SAVINGS_GOAL_HORIZON_PORT,
      useExisting: SupabaseBudgetRepository,
    },
    {
      provide: BUDGET_RECALCULATION_PORT,
      useExisting: RecalculateBudgetBalancesUseCase,
    },
    {
      provide: BUDGET_PRECOMPUTED_RECALCULATION_PORT,
      useExisting: RecalculateBudgetBalancesUseCase,
    },
    {
      provide: BUDGET_AVAILABLE_PREVIEW_PORT,
      useExisting: RecalculateBudgetBalancesUseCase,
    },
    {
      provide: BUDGET_PERIOD_LOOKUP_PORT,
      useExisting: ResolveNextMonthBudgetUseCase,
    },
    {
      provide: BUDGET_PROVISIONING_PORT,
      useExisting: EnsureBudgetsForPeriodsUseCase,
    },
    { provide: BUDGET_MONTH_READ_PORT, useExisting: ReadBudgetMonthUseCase },
    { provide: BUDGET_WRITE_PORT, useExisting: WriteBudgetsInProcessUseCase },
    BudgetMapper,
    createInfoLoggerProvider(BudgetController.name),
    createInfoLoggerProvider(HasBudgetsUseCase.name),
    createInfoLoggerProvider(FindAllBudgetsUseCase.name),
    createInfoLoggerProvider(FindAllSparseBudgetsUseCase.name),
    createInfoLoggerProvider(ExportAllBudgetsUseCase.name),
    createInfoLoggerProvider(CreateBudgetUseCase.name),
    createInfoLoggerProvider(GenerateBudgetsUseCase.name),
    createInfoLoggerProvider(FindBudgetUseCase.name),
    createInfoLoggerProvider(FindBudgetWithDetailsUseCase.name),
    createInfoLoggerProvider(ListEarlierSeparatedMovementsUseCase.name),
    createInfoLoggerProvider(UpdateBudgetUseCase.name),
    createInfoLoggerProvider(RemoveBudgetUseCase.name),
    createInfoLoggerProvider(RecalculateBudgetBalancesUseCase.name),
    createInfoLoggerProvider(EnsureBudgetsForPeriodsUseCase.name),
    createInfoLoggerProvider(SupabaseBudgetRepository.name),
  ],
  exports: [
    BUDGET_RECALCULATION_PORT,
    BUDGET_PRECOMPUTED_RECALCULATION_PORT,
    BUDGET_AVAILABLE_PREVIEW_PORT,
    BUDGET_PERIOD_LOOKUP_PORT,
    BUDGET_PROVISIONING_PORT,
    BUDGET_MONTH_READ_PORT,
    BUDGET_WRITE_PORT,
    SAVINGS_GOAL_HORIZON_PORT,
  ],
})
export class BudgetModule {}

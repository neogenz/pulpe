import { Module } from '@nestjs/common';
import { BudgetController } from './infrastructure/http/budget.controller';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';
import { BudgetMapper } from './infrastructure/mappers/budget.mapper';
import { HasBudgetsUseCase } from './application/has-budgets.use-case';
import { FindAllBudgetsUseCase } from './application/find-all-budgets.use-case';
import { FindAllSparseBudgetsUseCase } from './application/find-all-sparse-budgets.use-case';
import { ExportAllBudgetsUseCase } from './application/export-all-budgets.use-case';
import { CreateBudgetUseCase } from './application/create-budget.use-case';
import { GenerateBudgetsUseCase } from './application/generate-budgets.use-case';
import { FindBudgetUseCase } from './application/find-budget.use-case';
import { FindBudgetWithDetailsUseCase } from './application/find-budget-with-details.use-case';
import { ListEarlierSeparatedMovementsUseCase } from './application/list-earlier-separated-movements.use-case';
import { RemoveBudgetUseCase } from './application/remove-budget.use-case';
import { GetBudgetDeletionImpactUseCase } from './application/get-budget-deletion-impact.use-case';
import { RecalculateBudgetBalancesUseCase } from './application/recalculate-budget-balances.use-case';
import { ResolveNextMonthBudgetUseCase } from './application/resolve-next-month-budget.use-case';
import { EnsureBudgetsForPeriodsUseCase } from './application/ensure-budgets-for-periods.use-case';
import { ReadBudgetMonthUseCase } from './application/read-budget-month.use-case';
import { WriteBudgetsInProcessUseCase } from './application/write-budgets-in-process.use-case';

@Module({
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
    RemoveBudgetUseCase,
    GetBudgetDeletionImpactUseCase,
    RecalculateBudgetBalancesUseCase,
    ResolveNextMonthBudgetUseCase,
    EnsureBudgetsForPeriodsUseCase,
    ReadBudgetMonthUseCase,
    WriteBudgetsInProcessUseCase,
    SupabaseBudgetRepository,
    BudgetMapper,
  ],
  exports: [
    RecalculateBudgetBalancesUseCase,
    ResolveNextMonthBudgetUseCase,
    EnsureBudgetsForPeriodsUseCase,
    ReadBudgetMonthUseCase,
    WriteBudgetsInProcessUseCase,
    SupabaseBudgetRepository,
  ],
})
export class BudgetModule {}

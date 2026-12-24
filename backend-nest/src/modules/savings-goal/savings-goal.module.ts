import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { BudgetLineModule } from '@modules/budget-line/budget-line.module';
import { BudgetTemplateModule } from '@modules/budget-template/budget-template.module';
import { SavingsGoalController } from './infrastructure/http/savings-goal.controller';
import { SupabaseSavingsGoalRepository } from './infrastructure/persistence/supabase-savings-goal.repository';
import { SavingsGoalMapper } from './infrastructure/mappers/savings-goal.mapper';
import { FindAllSavingsGoalsUseCase } from './application/find-all-savings-goals.use-case';
import { ReadSavingsGoalsInProcessUseCase } from './application/read-savings-goals-in-process.use-case';
import { FindSavingsGoalUseCase } from './application/find-savings-goal.use-case';
import { CreateSavingsGoalUseCase } from './application/create-savings-goal.use-case';
import { UpdateSavingsGoalUseCase } from './application/update-savings-goal.use-case';
import { RemoveSavingsGoalUseCase } from './application/remove-savings-goal.use-case';
import { GetSavingsGoalProgressUseCase } from './application/get-savings-goal-progress.use-case';
import { GetSavingsGoalContributionsUseCase } from './application/get-savings-goal-contributions.use-case';
import { ApplySavingsGoalPlanUseCase } from './application/apply-savings-goal-plan.use-case';
import { GetSavingsGoalFutureLinesUseCase } from './application/get-savings-goal-future-lines.use-case';
import { ApplySavingsGoalGenerationStopUseCase } from './application/apply-savings-goal-generation-stop.use-case';
import { GetSavingsGoalDeletionImpactUseCase } from './application/get-savings-goal-deletion-impact.use-case';
import { GetSavingsGoalWithdrawalOptionsUseCase } from './application/get-savings-goal-withdrawal-options.use-case';
import { GetSavingsGoalWithdrawalsUseCase } from './application/get-savings-goal-withdrawals.use-case';
import { SavingsGoalWithdrawalPolicyService } from './application/savings-goal-withdrawal-policy.service';

@Module({
  imports: [BudgetModule, BudgetLineModule, BudgetTemplateModule],
  controllers: [SavingsGoalController],
  providers: [
    FindAllSavingsGoalsUseCase,
    ReadSavingsGoalsInProcessUseCase,
    FindSavingsGoalUseCase,
    CreateSavingsGoalUseCase,
    UpdateSavingsGoalUseCase,
    RemoveSavingsGoalUseCase,
    GetSavingsGoalProgressUseCase,
    GetSavingsGoalContributionsUseCase,
    ApplySavingsGoalPlanUseCase,
    GetSavingsGoalFutureLinesUseCase,
    ApplySavingsGoalGenerationStopUseCase,
    GetSavingsGoalDeletionImpactUseCase,
    GetSavingsGoalWithdrawalOptionsUseCase,
    GetSavingsGoalWithdrawalsUseCase,
    SavingsGoalWithdrawalPolicyService,
    SupabaseSavingsGoalRepository,
    SavingsGoalMapper,
  ],
  exports: [
    SavingsGoalWithdrawalPolicyService,
    ReadSavingsGoalsInProcessUseCase,
  ],
})
export class SavingsGoalModule {}

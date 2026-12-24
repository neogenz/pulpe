import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { BudgetTemplateModule } from '@modules/budget-template/budget-template.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { UserModule } from '@modules/user/user.module';
import { BudgetLineController } from './infrastructure/http/budget-line.controller';
import { SupabaseBudgetLineRepository } from './infrastructure/persistence/supabase-budget-line.repository';
import { SupabaseBudgetLineSpreadReader } from './infrastructure/persistence/supabase-budget-line-spread.reader';
import { BudgetLineMapper } from './infrastructure/mappers/budget-line.mapper';
import { FindBudgetLineUseCase } from './application/find-budget-line.use-case';
import { CreateBudgetLineUseCase } from './application/create-budget-line.use-case';
import { CreateBudgetLineSpreadUseCase } from './application/create-budget-line-spread.use-case';
import { CreateSavingsWithdrawalUseCase } from './application/create-savings-withdrawal.use-case';
import { DeleteSavingsWithdrawalUseCase } from './application/delete-savings-withdrawal.use-case';
import { SpreadBudgetLineFromLineUseCase } from './application/spread-budget-line-from-line.use-case';
import { FindBudgetLinesBySpreadGroupUseCase } from './application/find-budget-lines-by-spread-group.use-case';
import { UpdateBudgetLineUseCase } from './application/update-budget-line.use-case';
import { RemoveBudgetLineUseCase } from './application/remove-budget-line.use-case';
import { ResetBudgetLineFromTemplateUseCase } from './application/reset-budget-line-from-template.use-case';
import { ToggleBudgetLineCheckUseCase } from './application/toggle-budget-line-check.use-case';
import { CheckTransactionsUseCase } from './application/check-transactions.use-case';
import { PostponeBudgetLineUseCase } from './application/postpone-budget-line.use-case';
import { WriteBudgetLinesInProcessUseCase } from './application/write-budget-lines-in-process.use-case';

@Module({
  imports: [BudgetModule, BudgetTemplateModule, CurrencyModule, UserModule],
  controllers: [BudgetLineController],
  providers: [
    FindBudgetLineUseCase,
    CreateBudgetLineUseCase,
    CreateBudgetLineSpreadUseCase,
    CreateSavingsWithdrawalUseCase,
    DeleteSavingsWithdrawalUseCase,
    SpreadBudgetLineFromLineUseCase,
    FindBudgetLinesBySpreadGroupUseCase,
    UpdateBudgetLineUseCase,
    RemoveBudgetLineUseCase,
    ResetBudgetLineFromTemplateUseCase,
    ToggleBudgetLineCheckUseCase,
    CheckTransactionsUseCase,
    PostponeBudgetLineUseCase,
    WriteBudgetLinesInProcessUseCase,
    SupabaseBudgetLineSpreadReader,
    SupabaseBudgetLineRepository,
    BudgetLineMapper,
  ],
  exports: [
    CreateBudgetLineSpreadUseCase,
    FindBudgetLinesBySpreadGroupUseCase,
    CheckTransactionsUseCase,
    WriteBudgetLinesInProcessUseCase,
  ],
})
export class BudgetLineModule {}

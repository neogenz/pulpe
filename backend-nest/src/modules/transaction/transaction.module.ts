import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { BudgetLineModule } from '@modules/budget-line/budget-line.module';
import { CurrencyModule } from '@modules/currency/currency.module';
import { SavingsGoalModule } from '@modules/savings-goal/savings-goal.module';
import { UserModule } from '@modules/user/user.module';
import { TransactionController } from './infrastructure/http/transaction.controller';
import { SupabaseTransactionRepository } from './infrastructure/persistence/supabase-transaction.repository';
import { TransactionMapper } from './infrastructure/mappers/transaction.mapper';
import { FindTransactionUseCase } from './application/find-transaction.use-case';
import { CreateTransactionUseCase } from './application/create-transaction.use-case';
import { UpdateTransactionUseCase } from './application/update-transaction.use-case';
import { RemoveTransactionUseCase } from './application/remove-transaction.use-case';
import { ToggleTransactionCheckUseCase } from './application/toggle-transaction-check.use-case';
import { SearchTransactionsUseCase } from './application/search-transactions.use-case';
import { SearchTransactionsInProcessUseCase } from './application/search-transactions-in-process.use-case';
import { WriteTransactionsInProcessUseCase } from './application/write-transactions-in-process.use-case';
import { PostponeTransactionUseCase } from './application/postpone-transaction.use-case';
import { SpreadTransactionFromTxnUseCase } from './application/spread-transaction-from-txn.use-case';
import { HasTransactionsUseCase } from './application/has-transactions.use-case';

@Module({
  // SavingsGoalModule fournit SavingsGoalWithdrawalPolicyService : un revenu venu
  // d'un objectif ne s'écrit que sous la règle de solde de cet objectif.
  imports: [
    BudgetModule,
    BudgetLineModule,
    CurrencyModule,
    SavingsGoalModule,
    UserModule,
  ],
  controllers: [TransactionController],
  providers: [
    FindTransactionUseCase,
    CreateTransactionUseCase,
    UpdateTransactionUseCase,
    RemoveTransactionUseCase,
    ToggleTransactionCheckUseCase,
    SearchTransactionsUseCase,
    SearchTransactionsInProcessUseCase,
    PostponeTransactionUseCase,
    SpreadTransactionFromTxnUseCase,
    HasTransactionsUseCase,
    SupabaseTransactionRepository,
    WriteTransactionsInProcessUseCase,
    TransactionMapper,
  ],
  exports: [
    SpreadTransactionFromTxnUseCase,
    CreateTransactionUseCase,
    SearchTransactionsInProcessUseCase,
    WriteTransactionsInProcessUseCase,
  ],
})
export class TransactionModule {}

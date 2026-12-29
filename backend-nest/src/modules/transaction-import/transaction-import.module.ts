import { Module } from '@nestjs/common';
import { BudgetModule } from '@modules/budget/budget.module';
import { UserModule } from '@modules/user/user.module';
import { TransactionImportController } from './infrastructure/http/transaction-import.controller';
import { SupabaseTransactionImportRepository } from './infrastructure/persistence/supabase-transaction-import.repository';
import { Camt053Parser } from './infrastructure/parsers/camt053.parser';
import { STATEMENT_PARSER } from './domain/ports/statement-parser.port';
import { PreviewTransactionImportUseCase } from './application/preview-transaction-import.use-case';
import { ConfirmTransactionImportUseCase } from './application/confirm-transaction-import.use-case';

@Module({
  imports: [BudgetModule, UserModule],
  controllers: [TransactionImportController],
  providers: [
    { provide: STATEMENT_PARSER, useClass: Camt053Parser },
    SupabaseTransactionImportRepository,
    PreviewTransactionImportUseCase,
    ConfirmTransactionImportUseCase,
  ],
})
export class TransactionImportModule {}

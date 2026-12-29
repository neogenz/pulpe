import type { TransactionImportFormat } from 'pulpe-shared';
import type { BankStatement } from '../bank-statement.entity';

export const STATEMENT_PARSER = Symbol('STATEMENT_PARSER');

export interface StatementParser {
  readonly format: TransactionImportFormat;
  /** Cheap sniff of the raw text; true means "this file claims to be in my format". */
  accepts(content: string): boolean;
  /** Throws `MalformedStatementError` when the file cannot be read. */
  parse(content: string): BankStatement;
}

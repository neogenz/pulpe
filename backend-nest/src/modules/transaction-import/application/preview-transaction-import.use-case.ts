import { Inject, Injectable } from '@nestjs/common';
import type {
  TransactionImportError,
  TransactionImportPreview,
} from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseTransactionImportRepository } from '../infrastructure/persistence/supabase-transaction-import.repository';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { accountCurrency } from '@common/utils/account-currency';
import {
  type BankStatement,
  MalformedStatementError,
} from '../domain/bank-statement.entity';
import {
  STATEMENT_PARSER,
  type StatementParser,
} from '../domain/ports/statement-parser.port';
import type {
  AttachableLine,
  ImportCandidate,
} from '../domain/transaction-import.entity';
import {
  budgetPeriodBounds,
  classifyOperations,
  findStatementErrors,
  fingerprintMaterials,
  validateOperations,
} from '../domain/transaction-import.formulas';

export interface TransactionImportAnalysis {
  preview: TransactionImportPreview;
  /** What a confirmation would write; meaningless while `preview.errors` is non-empty. */
  candidates: ImportCandidate[];
  /** The Prévisions a candidate may be attached to. */
  lines: AttachableLine[];
}

/**
 * Turns a raw bank file into what the user sees and what the confirmation
 * writes. Preview and confirmation both run it, so the confirmation never
 * trusts anything the client sends back but the file itself.
 */
@Injectable()
export class PreviewTransactionImportUseCase {
  constructor(
    @Inject(STATEMENT_PARSER) private readonly parser: StatementParser,
    private readonly repo: SupabaseTransactionImportRepository,
    @InjectPinoLogger(PreviewTransactionImportUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    content: string,
    budgetId: string,
    user: Pick<AuthenticatedUser, 'currency' | 'payDayOfMonth'>,
  ): Promise<TransactionImportAnalysis> {
    // The budget lookup doubles as the ownership check: it runs first, so the
    // Prévisions are never read for a budget that is not the caller's.
    const budget = await this.repo.findTargetBudget(budgetId);
    const lines = await this.repo.findAttachableLines(budget.id);
    const currency = accountCurrency(user.currency, this.logger);
    const period = budgetPeriodBounds(
      budget.month,
      budget.year,
      user.payDayOfMonth ?? null,
    );
    const rejected = (
      format: TransactionImportPreview['format'],
      errors: TransactionImportError[],
    ): TransactionImportAnalysis => ({
      preview: {
        format,
        period,
        currency,
        operations: [],
        errors,
        budgetLines: lines,
      },
      candidates: [],
      lines,
    });

    if (!this.parser.accepts(content)) {
      return rejected(null, [{ code: 'unsupported_format', position: null }]);
    }

    const statement = this.parse(content, budgetId);
    if (!statement) {
      return rejected(this.parser.format, [
        { code: 'malformed_file', position: null },
      ]);
    }

    const statementErrors = findStatementErrors(statement);
    if (statementErrors.length > 0) {
      return rejected(this.parser.format, statementErrors);
    }

    const { valid, errors } = validateOperations(
      statement.operations,
      currency,
    );
    const fingerprints = this.repo.fingerprint(
      fingerprintMaterials(statement.format, valid),
    );
    const { operations, candidates } = classifyOperations({
      operations: valid,
      fingerprints,
      importedFingerprints:
        await this.repo.findImportedFingerprints(fingerprints),
      period,
      lines,
    });

    return {
      preview: {
        format: this.parser.format,
        period,
        currency,
        operations,
        errors,
        budgetLines: lines,
      },
      candidates,
      lines,
    };
  }

  private parse(content: string, budgetId: string): BankStatement | null {
    try {
      return this.parser.parse(content);
    } catch (error) {
      if (!(error instanceof MalformedStatementError)) throw error;
      // The reason names a structural problem, never the file's content.
      this.logger.warn(
        {
          operation: 'transactionImport.parse',
          format: this.parser.format,
          budgetId,
          reason: error.message,
        },
        'Bank export could not be parsed',
      );
      return null;
    }
  }
}

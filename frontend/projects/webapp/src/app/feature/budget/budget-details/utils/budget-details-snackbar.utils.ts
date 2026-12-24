import type { TranslocoService } from '@jsverse/transloco';
import type {
  BudgetLine,
  BudgetLineSpreadCreate,
  BudgetLineSpreadResponse,
  SupportedCurrency,
  Transaction,
} from 'pulpe-shared';

import { formatAppCurrency } from '@core/currency';

/**
 * Success toast for a smoothed expense (PUL-17). Base line counts the created
 * occurrences; suffixes surface auto-created budgets and months skipped for
 * lack of a default template.
 */
export function computeSpreadSnackbarMessage(
  outcome: Pick<
    BudgetLineSpreadResponse['data'],
    'lines' | 'createdBudgets' | 'skippedMonths'
  >,
  transloco: TranslocoService,
): string {
  let message = transloco.translate('budget.spreadSuccess', {
    count: outcome.lines.length,
  });

  if (outcome.createdBudgets.length > 0) {
    message += transloco.translate('budget.spreadCreatedBudgetsSuffix', {
      count: outcome.createdBudgets.length,
    });
  }

  if (outcome.skippedMonths.length > 0) {
    message += transloco.translate('budget.spreadSkippedMonthsSuffix', {
      count: outcome.skippedMonths.length,
    });
  }

  return message;
}

/**
 * PUL-17 — derive the `{amount} sur {count} mois` echo shown in the processing
 * dialog from an additive spread-create DTO. In `total` mode the user typed the
 * total to smooth; in `perMonth` mode the committed total is the per-month
 * figure replicated over every target month.
 */
export function spreadCreateEcho(value: BudgetLineSpreadCreate): {
  amount: number;
  monthCount: number;
} {
  const monthCount = value.months.length;
  const amount =
    value.mode === 'total'
      ? (value.totalAmount ?? 0)
      : (value.perMonthAmount ?? 0) * monthCount;
  return { amount, monthCount };
}

export function computeEnvelopeSnackbarMessage(
  budgetLineId: string,
  budgetLines: BudgetLine[],
  transactions: Transaction[],
  currency: SupportedCurrency,
  transloco: TranslocoService,
): string | null {
  const budgetLine = budgetLines.find((line) => line.id === budgetLineId);
  if (!budgetLine || budgetLine.checkedAt == null) return null;

  const consumed = transactions
    .filter(
      (tx) =>
        tx.budgetLineId === budgetLineId &&
        tx.checkedAt != null &&
        (tx.kind === 'income') === (budgetLine.kind === 'income'),
    )
    .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

  const envelopeAmount = Math.abs(budgetLine.amount);
  const toCents = (amount: number) => Math.round(amount * 100);

  if (toCents(consumed) > toCents(envelopeAmount)) {
    return transloco.translate('budget.snackbar.envelopeOver', {
      consumed: formatAppCurrency(consumed, currency),
      envelope: formatAppCurrency(envelopeAmount, currency),
    });
  }
  return transloco.translate('budget.snackbar.envelopeWithin', {
    envelope: formatAppCurrency(envelopeAmount, currency),
  });
}

export function computeTransactionSnackbarMessage(
  transactionId: string,
  transactions: Transaction[],
  currency: SupportedCurrency,
  transloco: TranslocoService,
): string | null {
  const transaction = transactions.find((tx) => tx.id === transactionId);
  if (!transaction || transaction.checkedAt == null) return null;

  return transloco.translate('budget.snackbar.transactionChecked', {
    amount: formatAppCurrency(Math.abs(transaction.amount), currency),
  });
}

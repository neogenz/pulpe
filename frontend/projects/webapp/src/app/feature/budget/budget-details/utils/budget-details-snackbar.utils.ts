import type { MatSnackBar } from '@angular/material/snack-bar';
import type { TranslocoService } from '@jsverse/transloco';
import type {
  BudgetLine,
  BudgetLineSavingsWithdrawalCreate,
  BudgetLineSavingsWithdrawalResponse,
  BudgetLineSpreadCreate,
  BudgetLineSpreadResponse,
  SupportedCurrency,
  Transaction,
} from 'pulpe-shared';

import { formatAppCurrency } from '@core/currency';
import type { MutationOutcome } from '../store/budget-details-store';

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
 * PUL-17 — submit a smoothed expense (additive create) and surface the outcome.
 *
 * On success: the occurrences toast. On a failure that could land differently, a
 * "Réessayer" toast whose action re-submits the SAME DTO — crucially the SAME
 * `spreadGroupId`. That is what makes the idempotency key actually do its job:
 * the retry replays the original group server-side (or heals a balance left
 * stale by a post-commit failure) instead of creating a duplicate. Recurses so
 * each failed retry can be retried again.
 *
 * A refusal the server already decided on gets "Fermer" instead: replaying the
 * same body earns the same verdict, and the message already says what to change.
 *
 * The mutation is injected as `create` so this stays decoupled from the store; the
 * caller passes `(v) => store.createBudgetLineSpread(v)`.
 */
export async function submitSpreadWithRetry(
  value: BudgetLineSpreadCreate,
  create: (
    value: BudgetLineSpreadCreate,
  ) => Promise<MutationOutcome<BudgetLineSpreadResponse['data']>>,
  snackBar: MatSnackBar,
  transloco: TranslocoService,
): Promise<void> {
  const outcome = await create(value);
  if (outcome.data) {
    snackBar.open(
      computeSpreadSnackbarMessage(outcome.data, transloco),
      transloco.translate('common.close'),
    );
    return;
  }

  const ref = snackBar.open(
    outcome.error ?? transloco.translate('budgetLine.spread.error'),
    transloco.translate(outcome.retryable ? 'common.retry' : 'common.close'),
    { duration: 8000 },
  );
  if (!outcome.retryable) return;
  ref.onAction().subscribe(() => {
    void submitSpreadWithRetry(value, create, snackBar, transloco);
  });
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

/**
 * PUL-292 — submit a savings withdrawal (create the linked couple) and surface
 * the outcome. On success: a confirmation toast. On a failure that could land
 * differently, a "Réessayer" toast that re-submits the SAME DTO — the SAME
 * `groupId` — so the retry replays the original couple server-side (or heals a
 * balance left stale by a post-commit failure) instead of creating a duplicate.
 * Recurses so each failed retry can be retried again. A refusal the server
 * already decided on gets "Fermer". Mirrors `submitSpreadWithRetry`.
 */
export async function submitSavingsWithdrawalWithRetry(
  value: BudgetLineSavingsWithdrawalCreate,
  create: (
    value: BudgetLineSavingsWithdrawalCreate,
  ) => Promise<MutationOutcome<BudgetLineSavingsWithdrawalResponse['data']>>,
  snackBar: MatSnackBar,
  transloco: TranslocoService,
): Promise<void> {
  const outcome = await create(value);
  if (outcome.data) {
    snackBar.open(
      transloco.translate('budget.savingsWithdrawal.success'),
      transloco.translate('common.close'),
    );
    return;
  }

  const ref = snackBar.open(
    outcome.error ?? transloco.translate('budget.savingsWithdrawal.error'),
    transloco.translate(outcome.retryable ? 'common.retry' : 'common.close'),
    { duration: 8000 },
  );
  if (!outcome.retryable) return;
  ref.onAction().subscribe(() => {
    void submitSavingsWithdrawalWithRetry(value, create, snackBar, transloco);
  });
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

/**
 * A refused mutation surfaces here, never on the page-level error signal: the
 * budget stays on screen and the server's own reason is what the user reads.
 */
export function openMutationErrorSnackbar(
  message: string,
  snackBar: MatSnackBar,
  transloco: TranslocoService,
): void {
  snackBar.open(message, transloco.translate('common.close'), {
    panelClass: ['pulpe-snackbar-error'],
  });
}

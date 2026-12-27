import type {
  BudgetPeriodDates,
  SupportedCurrency,
  Transaction,
} from "pulpe-shared";
import { useState } from "react";

import { useTranslation } from "@/core/i18n/locale-store";
import { Notice } from "@/core/ui/notice";
import { TransactionSheet } from "@/features/transactions/components/transaction-sheet";
import {
  removalFailureNotice,
  removalUndoNotice,
} from "@/features/transactions/removal-notices";
import { useTransactionRemoval } from "@/features/transactions/use-transaction-removal";

/**
 * Opening a movement for correction, wherever it is listed: the sheet in edit
 * mode, its deletion with the way back, and the notice that reports both.
 * `requestEditMovement` on iOS.
 */
export function useMovementEditor(
  budgetId: string | null,
  currency: SupportedCurrency,
  period: BudgetPeriodDates,
) {
  const { t } = useTranslation();
  const [edited, setEdited] = useState<Transaction | null>(null);
  const [isUpdated, setUpdated] = useState(false);
  const removal = useTransactionRemoval();

  const element = (
    <>
      {budgetId !== null && edited !== null && (
        <TransactionSheet
          key={edited.id}
          isVisible
          onDismiss={() => setEdited(null)}
          budgetId={budgetId}
          currency={currency}
          period={period}
          transaction={edited}
          onSaved={() => {
            setEdited(null);
            setUpdated(true);
          }}
          onDelete={() => removal.remove(edited, () => setEdited(null))}
          isDeleting={removal.isPending}
          hasDeleteFailed={removal.failure === "delete"}
        />
      )}
      {removal.failure !== null ? (
        removalFailureNotice(removal, t)
      ) : removal.last !== null ? (
        removalUndoNotice(removal, t)
      ) : (
        <Notice
          clearsFab
          visible={isUpdated}
          onDismiss={() => setUpdated(false)}
        >
          {t("budgets.mutations.outcome.activityUpdated")}
        </Notice>
      )}
    </>
  );

  return { edit: setEdited, isOpen: edited !== null, element };
}

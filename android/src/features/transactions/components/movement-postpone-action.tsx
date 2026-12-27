import {
  addMonths,
  type BudgetPeriod,
  type SupportedCurrency,
  type Transaction,
} from "pulpe-shared";
import { useState } from "react";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatMonthName } from "@/core/ui/date-format";
import { useBudgetPeriods } from "@/features/budgets/budget-queries";
import {
  effectBlockFor,
  ImpactConfirmSheet,
} from "@/features/budget-details/components/impact-confirm-sheet";
import type { MonthEffect } from "@/features/budget-details/month-impact";
import { selectBudgetIdForPeriod } from "@/features/current-month/current-month-view-model";

import { isMovementPostponeEligible } from "../movement-postpone-gate";
import { usePostponeTransaction } from "../transaction-mutations";

interface MovementPostponeActionProps {
  transaction: Transaction;
  /** The month the movement sits in. */
  period: BudgetPeriod;
  currency: SupportedCurrency;
  /** What leaving the month does to the disponible and its accounts. */
  effect?: MonthEffect | null;
  onPostponed: () => void;
}

/**
 * « Reporter » in the edit sheet of a free, unpointed movement, offered only
 * once next month's budget is known to exist (iOS hides it otherwise).
 */
export function MovementPostponeAction({
  transaction,
  period,
  currency,
  effect = null,
  onPostponed,
}: MovementPostponeActionProps) {
  const { locale, t } = useTranslation();
  const target = addMonths(period, 1);
  const periods = useBudgetPeriods(target.year);
  const postpone = usePostponeTransaction();
  const [isConfirming, setConfirming] = useState(false);

  if (
    !isMovementPostponeEligible(transaction) ||
    !periods.isSuccess ||
    selectBudgetIdForPeriod(periods.data, target) === null
  ) {
    return null;
  }

  return (
    <>
      <ActionButton
        testID="transaction-postpone"
        variant="secondary"
        size="small"
        onPress={() => setConfirming(true)}
      >
        {t("budgets.postpone.confirm")}
      </ActionButton>
      <ImpactConfirmSheet
        isVisible={isConfirming}
        onDismiss={() => {
          postpone.reset();
          setConfirming(false);
        }}
        title={t("budgets.postpone.title", {
          month: formatMonthName(target.month, target.year, locale),
        })}
        impact={
          effect === null
            ? undefined
            : effectBlockFor(t, effect, currency, transaction.kind)
        }
        currency={currency}
        confirmLabel={t("budgets.postpone.confirm")}
        isBusy={postpone.isPending}
        error={
          postpone.isError ? t("budgets.actions.line.failure.postpone") : null
        }
        onConfirm={() =>
          postpone.mutate(transaction.id, {
            onSuccess: () => {
              setConfirming(false);
              onPostponed();
            },
          })
        }
      />
    </>
  );
}

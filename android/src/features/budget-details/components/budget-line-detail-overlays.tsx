import {
  BudgetFormulas,
  type BudgetLine,
  type BudgetPeriod,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  type SupportedCurrency,
  type Transaction,
} from "pulpe-shared";
import { forwardRef, useImperativeHandle, useState } from "react";

import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import {
  capitalizeFirst,
  elidedKey,
  formatMonthName,
} from "@/core/ui/date-format";
import { useTranslation } from "@/core/i18n/locale-store";
import { budgetTiming } from "@/features/budgets/budget-list-selectors";
import {
  refetchStaleBudgetList,
  useBudgetList,
} from "@/features/budgets/budget-queries";
import { Notice } from "@/core/ui/notice";
import { refetchStaleNetWorth } from "@/features/net-worth/net-worth-queries";
import { useEffectContext } from "@/features/net-worth/use-effect-context";
import { useTransactionRemoval } from "@/features/transactions/use-transaction-removal";
import { TransactionSheet } from "@/features/transactions/components/transaction-sheet";

import {
  useDeleteBudgetLine,
  usePostponeBudgetLine,
} from "../budget-line-mutations";
import {
  budgetSide,
  effectOf,
  lineItem,
  type MonthLedger,
} from "../month-impact";
import { announceRemovedLine } from "../removed-line-notice";
import { postponeTargetPeriod } from "../postpone-gate";
import { repaymentPeriod } from "../savings-withdrawal/withdrawal-gate";
import { useDeleteSavingsWithdrawal } from "../savings-withdrawal/withdrawal-mutations";
import { SpreadExistingSheet } from "../spread/components/spread-existing-sheet";
import { SpreadOccurrencesSheet } from "../spread/components/spread-occurrences-sheet";
import { BudgetLineSheet } from "./budget-line-sheet";
import { CatchUpSheet } from "./catch-up-sheet";
import {
  availableOfTitle,
  effectBlockFor,
  ImpactConfirmSheet,
} from "./impact-confirm-sheet";

export interface BudgetLineDetailOverlaysHandle {
  editLine: () => void;
  editTransaction: (transaction: Transaction) => void;
  addTransaction: () => void;
  showSpread: () => void;
  showOccurrences: () => void;
  postpone: () => void;
  catchUp: () => void;
  confirmDelete: () => void;
  showToggleFailure: () => void;
}

interface BudgetLineDetailOverlaysProps {
  budgetId: string;
  period: BudgetPeriod;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  line: BudgetLine;
  /** The line's own movements. */
  transactions: Transaction[];
  /** The whole month, to say what leaving it does to the disponible. */
  ledger: MonthLedger;
  onLeave: () => void;
}

/** One owner for every form, dialog, notice and mutation above a line detail. */
export const BudgetLineDetailOverlays = forwardRef<
  BudgetLineDetailOverlaysHandle,
  BudgetLineDetailOverlaysProps
>(function BudgetLineDetailOverlays(
  {
    budgetId,
    period,
    currency,
    payDayOfMonth,
    line,
    transactions,
    ledger,
    onLeave,
  },
  ref,
) {
  const { locale, t } = useTranslation();
  // A closed month has no model to write into: « Chaque mois » would be a lie.
  const isClosedMonth =
    budgetTiming(period, getBudgetPeriodForDate(new Date(), payDayOfMonth)) ===
    "past";
  const periodDates = getBudgetPeriodDates(
    period.month,
    period.year,
    payDayOfMonth,
  );
  const remove = useDeleteBudgetLine();
  const removePair = useDeleteSavingsWithdrawal();
  const deletePair = (scope: "pair" | "repayment") =>
    removePair.mutate(
      { groupId: line.savingsWithdrawalGroupId as string, scope },
      {
        onSuccess: onLeave,
        onError: () => {
          setDeleteVisible(false);
          setFailure("deletePair");
        },
      },
    );
  const postpone = usePostponeBudgetLine();
  const budgets = useBudgetList();
  const removal = useTransactionRemoval();
  const [isEditVisible, setEditVisible] = useState(false);
  const [isDeleteVisible, setDeleteVisible] = useState(false);
  const [isPostponeVisible, setPostponeVisible] = useState(false);
  const [isCatchUpVisible, setCatchUpVisible] = useState(false);
  const [isAddVisible, setAddVisible] = useState(false);
  const [edited, setEdited] = useState<Transaction | null>(null);
  const [isSpreadVisible, setSpreadVisible] = useState(false);
  const [areOccurrencesVisible, setOccurrencesVisible] = useState(false);
  const [hasToggleFailed, setToggleFailed] = useState(false);
  const [failure, setFailure] = useState<"deletePair" | null>(null);

  useImperativeHandle(ref, () => ({
    editLine: () => setEditVisible(true),
    editTransaction: setEdited,
    addTransaction: () => setAddVisible(true),
    showSpread: () => setSpreadVisible(true),
    showOccurrences: () => setOccurrencesVisible(true),
    postpone: () => {
      void refetchStaleBudgetList();
      setPostponeVisible(true);
    },
    catchUp: () => setCatchUpVisible(true),
    confirmDelete: () => {
      void refetchStaleNetWorth();
      setDeleteVisible(true);
    },
    showToggleFailure: () => setToggleFailed(true),
  }));

  const incomePeriod = line.kind === "income" ? period : previousPeriod(period);
  const incomeMonthName = formatMonthName(
    incomePeriod.month,
    incomePeriod.year,
    locale,
  );
  const postponeTarget = postponeTargetPeriod(period);
  const nextMonthName = formatMonthName(
    postponeTarget.month,
    postponeTarget.year,
    locale,
  );
  const currentMonthName = formatMonthName(period.month, period.year, locale);
  const effectContext = useEffectContext();
  // Taking the prévision out: its movements stay, Hors prévision, and keep its account.
  const removalImpact = effectOf(ledger, effectContext, lineItem(line), null);
  const removalBlock =
    removalImpact === null
      ? undefined
      : effectBlockFor(t, removalImpact, currency, line.kind);
  const nextBudget = budgets.data?.find(
    ({ year, month }) =>
      year === postponeTarget.year && month === postponeTarget.month,
  );
  // Only the budget's own money travels with the report, not a separated account's.
  const postponeNote =
    nextBudget?.remaining !== undefined &&
    budgetSide(ledger).lines.some(({ id }) => id === line.id)
      ? t("budgets.postpone.nextMonth", {
          month: capitalizeFirst(nextMonthName, locale),
          remaining: formatAmount(nextBudget.remaining, currency),
          amount: formatAmount(line.amount, currency),
        })
      : undefined;
  // The board names the month's disponible, not the size of the move.
  const postponeBlock =
    removalBlock === undefined
      ? undefined
      : removalBlock.tone === "neutral"
        ? { ...removalBlock, note: postponeNote }
        : {
            ...removalBlock,
            title: availableOfTitle(t, currentMonthName),
            note: postponeNote,
          };
  const deleteMessage = [
    transactions.length > 0
      ? t("budgets.actions.line.deleteMovements", {
          count: transactions.length,
          total: formatAmount(
            BudgetFormulas.calculateConsumption(line, transactions).allocated,
            currency,
          ),
        })
      : null,
    removalImpact?.tone === "neutral" && removalImpact.accounts.length === 0
      ? t("budgets.actions.line.deleteNoMove")
      : null,
  ]
    .filter((sentence) => sentence !== null)
    .join(" ");
  const deleteParagraphs = [
    deleteMessage,
    line.templateLineId !== null
      ? t("budgets.actions.line.deleteTemplate", {
          month: currentMonthName,
          name: line.name,
        })
      : null,
  ]
    .filter((paragraph) => paragraph !== null && paragraph !== "")
    .join("\n");
  const repayment = repaymentPeriod(incomePeriod);
  const repaymentMonthName = formatMonthName(
    repayment.month,
    repayment.year,
    locale,
  );

  return (
    <>
      {/* One slot, the most pressing news first: four snackbars sharing the
          spot drew over one another. Lifted over the page's FAB. */}
      {removal.failure !== null ? (
        <Notice clearsFab visible onDismiss={removal.dismissFailure}>
          {t(`budgets.mutations.removal.${removal.failure}Error`)}
        </Notice>
      ) : failure !== null ? (
        <Notice clearsFab visible onDismiss={() => setFailure(null)}>
          {t(`budgets.actions.line.failure.${failure}`)}
        </Notice>
      ) : hasToggleFailed ? (
        <Notice
          clearsFab
          visible
          onDismiss={() => setToggleFailed(false)}
          action={{
            label: t("common.close"),
            onPress: () => setToggleFailed(false),
          }}
        >
          {t("budgets.mutations.toggleError")}
        </Notice>
      ) : (
        <Notice
          clearsFab
          visible={removal.last !== null}
          onDismiss={removal.forget}
          action={{ label: t("budgets.mutations.undo"), onPress: removal.undo }}
        >
          {removal.undoable.length === 1
            ? t("budgets.mutations.removal.removedOne", {
                name: removal.last?.name,
              })
            : t("budgets.mutations.removal.removedMany", {
                count: removal.undoable.length,
              })}
        </Notice>
      )}

      <BudgetLineSheet
        key={line.updatedAt}
        isVisible={isEditVisible}
        onDismiss={() => setEditVisible(false)}
        budgetId={budgetId}
        anchor={period}
        currency={currency}
        isEveryMonthDisabled={isClosedMonth}
        line={line}
        onSaved={() => setEditVisible(false)}
      />

      <TransactionSheet
        isVisible={isAddVisible}
        onDismiss={() => setAddVisible(false)}
        budgetId={budgetId}
        currency={currency}
        period={periodDates}
        envelope={{ id: line.id, name: line.name, kind: line.kind }}
        onSaved={() => setAddVisible(false)}
      />

      {edited !== null && (
        <TransactionSheet
          key={edited.id}
          isVisible
          onDismiss={() => setEdited(null)}
          budgetId={budgetId}
          currency={currency}
          period={periodDates}
          transaction={edited}
          onSaved={() => setEdited(null)}
          onDelete={() => removal.remove(edited, () => setEdited(null))}
          isDeleting={removal.isPending}
          hasDeleteFailed={removal.failure === "delete"}
        />
      )}

      <SpreadExistingSheet
        isVisible={isSpreadVisible}
        onDismiss={() => setSpreadVisible(false)}
        line={line}
        anchor={period}
        currency={currency}
        month={ledger}
        onSpread={onLeave}
      />

      {line.spreadGroupId != null && (
        <SpreadOccurrencesSheet
          isVisible={areOccurrencesVisible}
          onDismiss={() => setOccurrencesVisible(false)}
          spreadGroupId={line.spreadGroupId}
          viewedPeriod={period}
          payDayOfMonth={payDayOfMonth}
          currency={currency}
        />
      )}

      {/* Reporting moves the amount out of this month: say what that does to
          the disponible before it happens, not after. */}
      <ImpactConfirmSheet
        isVisible={isPostponeVisible}
        onDismiss={() => {
          postpone.reset();
          setPostponeVisible(false);
        }}
        title={t("budgets.postpone.title", { month: nextMonthName })}
        message={t("budgets.postpone.message", {
          amount: formatAmount(line.amount, currency),
          name: line.name,
          current: currentMonthName,
          next: nextMonthName,
        })}
        impact={postponeBlock}
        currency={currency}
        confirmLabel={t("budgets.postpone.confirm")}
        isBusy={postpone.isPending}
        error={
          postpone.isError ? t("budgets.actions.line.failure.postpone") : null
        }
        onConfirm={() =>
          postpone.mutate(line.id, {
            onSuccess: () => {
              setPostponeVisible(false);
              onLeave();
            },
          })
        }
      />

      {isCatchUpVisible && (
        <CatchUpSheet
          onDismiss={() => setCatchUpVisible(false)}
          onDone={() => setCatchUpVisible(false)}
          ledger={ledger}
          focusLineId={line.id}
          monthName={currentMonthName}
          currency={currency}
        />
      )}

      {line.savingsWithdrawalGroupId == null && (
        <ImpactConfirmSheet
          isVisible={isDeleteVisible}
          onDismiss={() => {
            remove.reset();
            setDeleteVisible(false);
          }}
          title={t("budgets.actions.line.deleteTitle", { name: line.name })}
          message={deleteParagraphs}
          impact={
            removalImpact?.tone === "neutral" &&
            removalImpact.accounts.length === 0
              ? undefined
              : removalBlock
          }
          currency={currency}
          isDestructive
          confirmLabel={t("budgets.actions.line.deleteConfirm")}
          isBusy={remove.isPending}
          error={
            remove.isError ? t("budgets.actions.line.failure.deleteLine") : null
          }
          onConfirm={() =>
            remove.mutate(line.id, {
              onSuccess: () => {
                announceRemovedLine({
                  caption:
                    removalImpact === null || removalImpact.tone === "neutral"
                      ? t("budgets.actions.line.removedCaptionNeutral", {
                          name: line.name,
                        })
                      : t("budgets.actions.line.removedCaption", {
                          name: line.name,
                          amount: formatAmount(removalImpact.after, currency),
                        }),
                });
                onLeave();
              },
            })
          }
        />
      )}

      {line.savingsWithdrawalGroupId != null && (
        <ConfirmAlert
          isVisible={isDeleteVisible}
          onDismiss={() => setDeleteVisible(false)}
          title={t("budgets.actions.line.pairTitle")}
          message={t("budgets.actions.line.pairDescription", {
            amount: formatCurrency(line.amount, currency),
            incomeMonth: incomeMonthName,
            repaymentMonth: repaymentMonthName,
          })}
          confirmLabel={t("budgets.actions.line.cancelPair")}
          isDestructive
          isBusy={removePair.isPending}
          onConfirm={() => deletePair("pair")}
          secondaryLabel={t(
            elidedKey("budgets.actions.line.keepIncome", incomeMonthName),
            {
              month: incomeMonthName,
            },
          )}
          onSecondary={() => deletePair("repayment")}
        />
      )}
    </>
  );
});

function previousPeriod(period: BudgetPeriod): BudgetPeriod {
  return period.month === 1
    ? { year: period.year - 1, month: 12 }
    : { year: period.year, month: period.month - 1 };
}

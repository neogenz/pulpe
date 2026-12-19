import {
  type BudgetPeriod,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  type SeparatedAccountMovements,
  type SupportedCurrency,
  type Transaction,
  type TransactionKind,
} from "pulpe-shared";
import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { router } from "expo-router";
import { BackHandler, StyleSheet } from "react-native";
import { FAB, useTheme } from "react-native-paper";

import { Menu } from "@/core/ui/menu";
import { budgetTiming } from "@/features/budgets/budget-list-selectors";
import { Notice } from "@/core/ui/notice";
import { useTranslation } from "@/core/i18n/locale-store";
import { useCurrentMonth } from "@/features/current-month/current-month-queries";
import type { CurrentMonthViewModel } from "@/features/current-month/current-month-view-model";
import { ReconcileAccountsSheet } from "@/features/current-month/components/reconcile-accounts-sheet";
import { RealizedBalanceSheet } from "@/features/current-month/components/realized-balance-sheet";
import { TransactionSheet } from "@/features/transactions/components/transaction-sheet";
import { useTransactionRemoval } from "@/features/transactions/use-transaction-removal";

import type { MonthLedger } from "../month-impact";
import { clearRemovedLine, useRemovedLineNotice } from "../removed-line-notice";
import { SavingsWithdrawalSheet } from "../savings-withdrawal/components/savings-withdrawal-sheet";
import { BudgetLineSheet } from "./budget-line-sheet";
import { CatchUpSheet } from "./catch-up-sheet";

export interface BudgetDetailOverlaysHandle {
  editTransaction: (transaction: Transaction) => void;
  showTransactionMenu: (
    transaction: Transaction,
    anchor: { x: number; y: number },
  ) => void;
  showWithdrawal: () => void;
  /** « Comparer mes comptes »: the current month's own check against the bank. */
  showReconcile: () => void;
  /** Opens the forecast sheet, on one nature when a section's « Ajouter » asked. */
  showForecast: (kind?: TransactionKind) => void;
  showRealizedBalance: () => void;
  showCatchUp: () => void;
  showToggleFailure: () => void;
  /** Offers to take a pointing back: under "À pointer" the row just left. */
  showPointed: (pointed: { name: string; undo: () => void } | null) => void;
}

interface BudgetDetailOverlaysProps {
  budgetId: string;
  period: BudgetPeriod;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  missingAmount: number;
  viewModel: CurrentMonthViewModel | null;
  /** The whole month, for « Rattraper ». */
  ledger: MonthLedger;
  /** The month's movements of each separated account, for « Comparer avec mes comptes ». */
  separatedAccounts: SeparatedAccountMovements[];
  /** The month in a sentence: « novembre ». */
  monthName: string;
}

/** One owner for every action surface mounted above the budget route. */
export const BudgetDetailOverlays = forwardRef<
  BudgetDetailOverlaysHandle,
  BudgetDetailOverlaysProps
>(function BudgetDetailOverlays(
  {
    budgetId,
    period,
    currency,
    payDayOfMonth,
    missingAmount,
    viewModel,
    ledger,
    separatedAccounts,
    monthName,
  },
  ref,
) {
  const theme = useTheme();
  const { t } = useTranslation();
  // Held against the bank today: a past or a future month offers no comparison.
  const isCurrentMonth = useCurrentMonth().budgetId === budgetId;
  const [isLineSheetVisible, setLineSheetVisible] = useState(false);
  const [forecastKind, setForecastKind] = useState<TransactionKind | undefined>(
    undefined,
  );
  const [isTransactionSheetVisible, setTransactionSheetVisible] =
    useState(false);
  const [edited, setEdited] = useState<Transaction | null>(null);
  const [contextual, setContextual] = useState<{
    transaction: Transaction;
    anchor: { x: number; y: number };
  } | null>(null);
  const [isWithdrawalVisible, setWithdrawalVisible] = useState(false);
  const [isRealizedVisible, setRealizedVisible] = useState(false);
  const [isCatchUpVisible, setCatchUpVisible] = useState(false);
  const [reconcileBudgetId, setReconcileBudgetId] = useState<string | null>(
    null,
  );
  const [reconcileNotice, setReconcileNotice] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<
    | "forecastAdded"
    | "activityAdded"
    | "activityUpdated"
    | "withdrawalReady"
    | "forecastUpdated"
    | null
  >(null);
  const [hasToggleFailed, setToggleFailed] = useState(false);
  const [pointed, setPointed] = useState<{
    name: string;
    undo: () => void;
  } | null>(null);
  const [isFabOpen, setFabOpen] = useState(false);
  // A closed month has no model to write into: « Chaque mois » would be a lie.
  const isClosedMonth =
    budgetTiming(period, getBudgetPeriodForDate(new Date(), payDayOfMonth)) ===
    "past";
  const periodDates = getBudgetPeriodDates(
    period.month,
    period.year,
    payDayOfMonth,
  );
  const removal = useTransactionRemoval();
  const removedLine = useRemovedLineNotice((state) => state.notice);
  // A notice left by a page opened without this month underneath must not wait for another month.
  useEffect(() => clearRemovedLine, []);

  // Back folds an open speed dial first, as Android's own menus do; without
  // this it left the budget with the dial still open over it.
  useEffect(() => {
    if (!isFabOpen) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        setFabOpen(false);
        return true;
      },
    );
    return () => subscription.remove();
  }, [isFabOpen]);

  useImperativeHandle(ref, () => ({
    editTransaction: setEdited,
    showTransactionMenu: (transaction, anchor) =>
      setContextual({ transaction, anchor }),
    showWithdrawal: () => setWithdrawalVisible(true),
    showReconcile: () => setReconcileBudgetId(budgetId),
    showForecast: (kind) => {
      setForecastKind(kind);
      setLineSheetVisible(true);
    },
    showRealizedBalance: () => setRealizedVisible(true),
    showCatchUp: () => setCatchUpVisible(true),
    showToggleFailure: () => setToggleFailed(true),
    showPointed: setPointed,
  }));

  return (
    <>
      {/* A budget is made of forecasts, and a loose operation is the other way
          to add to it: two actions behind one FAB, Material's speed dial. The
          owning route reserves FAB_CLEARANCE below its virtualized list. */}
      <FAB.Group
        testID="budget-add"
        open={isFabOpen}
        visible={
          !isLineSheetVisible && !isTransactionSheetVisible && edited === null
        }
        icon={isFabOpen ? "close" : "plus"}
        onStateChange={({ open }) => setFabOpen(open)}
        // Above the month tabs, which sit one layer over the list: the scrim
        // has to dim the whole page, tabs included, while the menu is open.
        style={styles.fabGroup}
        actions={[
          {
            icon: "calendar-check",
            label: t("budgets.mutations.forecastAction"),
            onPress: () => {
              setForecastKind(undefined);
              setLineSheetVisible(true);
            },
            testID: "budget-add-forecast",
          },
          {
            icon: "cash",
            label: t("budgets.mutations.activityAction"),
            onPress: () => {
              setTransactionSheetVisible(true);
            },
            testID: "budget-add-activity",
          },
        ]}
        accessibilityLabel={t("budgets.mutations.add")}
      />

      {/* One slot, the most pressing news first. Four snackbars in the same
          spot drew over one another — a failure could hide under the "Annuler"
          of a deletion, or a confirmation over it. */}
      {reconcileNotice !== null ? (
        <Notice clearsFab visible onDismiss={() => setReconcileNotice(null)}>
          {t(reconcileNotice)}
        </Notice>
      ) : removal.failure !== null ? (
        <Notice clearsFab visible onDismiss={removal.dismissFailure}>
          {t(`budgets.mutations.removal.${removal.failure}Error`)}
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
      ) : removedLine !== null ? (
        <Notice
          clearsFab
          visible
          confirms
          onDismiss={clearRemovedLine}
          caption={removedLine.caption}
        >
          {t("budgets.actions.line.removed")}
        </Notice>
      ) : removal.last !== null ? (
        <Notice
          clearsFab
          visible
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
      ) : pointed !== null ? (
        <Notice
          clearsFab
          visible
          onDismiss={() => setPointed(null)}
          action={{
            label: t("common.cancel"),
            onPress: () => {
              setPointed(null);
              pointed.undo();
            },
          }}
        >
          {t("home.checking.pointed", { name: pointed.name })}
        </Notice>
      ) : (
        <Notice
          clearsFab
          visible={savedMessage !== null}
          onDismiss={() => setSavedMessage(null)}
        >
          {savedMessage === null
            ? ""
            : t(`budgets.mutations.outcome.${savedMessage}`)}
        </Notice>
      )}

      <BudgetLineSheet
        // Remounted per nature: the draft starts from it once, at mount.
        key={forecastKind ?? "any"}
        initialKind={forecastKind}
        isVisible={isLineSheetVisible}
        onDismiss={() => setLineSheetVisible(false)}
        budgetId={budgetId}
        anchor={period}
        currency={currency}
        isEveryMonthDisabled={isClosedMonth}
        onSaved={() => {
          setLineSheetVisible(false);
          setSavedMessage("forecastAdded");
        }}
      />

      <TransactionSheet
        isVisible={isTransactionSheetVisible}
        onDismiss={() => setTransactionSheetVisible(false)}
        budgetId={budgetId}
        currency={currency}
        period={periodDates}
        onSaved={() => {
          setTransactionSheetVisible(false);
          setSavedMessage("activityAdded");
        }}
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
          onSaved={() => {
            setEdited(null);
            setSavedMessage("activityUpdated");
          }}
          onDelete={() => removal.remove(edited, () => setEdited(null))}
          isDeleting={removal.isPending}
          hasDeleteFailed={removal.failure === "delete"}
        />
      )}

      <Menu
        visible={contextual !== null}
        onDismiss={() => setContextual(null)}
        anchor={contextual?.anchor ?? { x: 0, y: 0 }}
      >
        <Menu.Item
          leadingIcon="pencil-outline"
          title={t("budgets.mutations.edit")}
          onPress={() => {
            setEdited(contextual?.transaction ?? null);
            setContextual(null);
          }}
        />
        <Menu.Item
          leadingIcon="trash-can-outline"
          title={t("budgets.mutations.delete")}
          titleStyle={{ color: theme.colors.error }}
          onPress={() => {
            if (contextual !== null) removal.remove(contextual.transaction);
            setContextual(null);
          }}
        />
      </Menu>

      {isCatchUpVisible && (
        <CatchUpSheet
          onDismiss={() => setCatchUpVisible(false)}
          onDone={() => {
            setCatchUpVisible(false);
            setSavedMessage("forecastUpdated");
          }}
          ledger={ledger}
          focusLineId={null}
          monthName={monthName}
          currency={currency}
        />
      )}

      <SavingsWithdrawalSheet
        isVisible={isWithdrawalVisible}
        onDismiss={() => setWithdrawalVisible(false)}
        budgetId={budgetId}
        viewedPeriod={period}
        missingAmount={missingAmount}
        currency={currency}
        onWithdrawn={() => {
          setWithdrawalVisible(false);
          setSavedMessage("withdrawalReady");
        }}
      />

      <ReconcileAccountsSheet
        isVisible={reconcileBudgetId !== null}
        onDismiss={() => setReconcileBudgetId(null)}
        onRecorded={() => {
          setReconcileBudgetId(null);
          setReconcileNotice("home.reconcile.recorded");
        }}
        onRecordFailed={() =>
          setReconcileNotice("budgets.mutations.activity.error")
        }
        onViewItemsToCheck={() => {
          setReconcileBudgetId(null);
          // Only offered on the current month, which is the one « À pointer » lists.
          router.push("/to-point");
        }}
        budgetId={reconcileBudgetId ?? ""}
        month={
          viewModel !== null && isCurrentMonth && budgetId === reconcileBudgetId
            ? {
                realized: viewModel.realized,
                available: viewModel.metrics.remaining,
                budgetLines: ledger.lines,
                transactions: ledger.transactions,
                separatedAccounts,
                period,
              }
            : null
        }
        currency={currency}
      />
      {viewModel !== null && (
        <RealizedBalanceSheet
          isVisible={isRealizedVisible}
          onDismiss={() => setRealizedVisible(false)}
          onReconcile={
            isCurrentMonth
              ? () => {
                  setRealizedVisible(false);
                  setReconcileBudgetId(budgetId);
                }
              : undefined
          }
          metrics={viewModel.metrics}
          realized={viewModel.realized}
          currency={currency}
          period={period}
        />
      )}
    </>
  );
});

const styles = StyleSheet.create({ fabGroup: { zIndex: 2 } });

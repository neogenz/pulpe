import { router, useFocusEffect, useIsFocused } from "expo-router";
import { compareBudgetPeriods, getBudgetPeriodDates } from "pulpe-shared";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { FAB, useTheme } from "react-native-paper";

import { usePushOnce } from "@/core/navigation/push-once";
import { useShowTabRoot } from "@/core/navigation/tab-route";
import {
  consumeAddExpenseRequest,
  useDeepLinkStore,
} from "@/core/linking/deep-links";
import { useWeeklyRecapSync } from "@/core/notifications/use-weekly-recap-sync";
import { useReminderPriming } from "@/core/notifications/use-reminder-priming";
import { dismissTip } from "@/core/tips/tips-store";
import { Tooltip } from "@/core/tips/tooltip";
import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { AccountAction, AmountsToggleAction } from "@/core/ui/bar-actions";
import { formatCurrency } from "@/core/ui/amount-format";
import {
  capitalizeFirst,
  formatDayMonthShort,
  formatMonthName,
} from "@/core/ui/date-format";
import { hapticFailure, hapticSuccess } from "@/core/ui/haptics";
import { NavTitle } from "@/core/ui/nav-title";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { FAB_CLEARANCE, RADIUS, SPACING } from "@/core/ui/theme";
import { Notice } from "@/core/ui/notice";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import {
  refetchStaleBudgetList,
  useBudgetList,
} from "@/features/budgets/budget-queries";
import { hasAvailableMonth } from "@/features/budgets/available-months";
import { shouldOfferWithdrawal } from "@/features/budget-details/savings-withdrawal/withdrawal-gate";
import { latestMovements } from "@/features/current-month/activity-window";
import { CalculationSheet } from "@/features/current-month/components/calculation-sheet";
import { HomeNoBudgetView } from "@/features/current-month/components/home-no-budget-view";
import { HomeStartCard } from "@/features/current-month/components/home-start-card";
import { HomeTodoCard } from "@/features/current-month/components/home-todo-card";
import { RecentMovementsSection } from "@/features/current-month/components/recent-movements-section";
import { TransactionSheet } from "@/features/transactions/components/transaction-sheet";
import { HomeHeroCard } from "@/features/current-month/components/home-hero-card";
import { HomeHeroSkeleton } from "@/features/current-month/components/home-hero-skeleton";
import { FeedbackSheet } from "@/features/feedback/components/feedback-sheet";
import { useAutomaticFeedbackPrompt } from "@/features/feedback/use-automatic-feedback-prompt";
import { NotificationPrimeSheet } from "@/features/current-month/components/notification-prime-sheet";
import { MonthRecapSheet } from "@/features/current-month/components/month-recap-sheet";
import {
  acknowledgeMonthRecap,
  useMonthRecapStore,
} from "@/features/current-month/month-recap-store";
import {
  monthRecap,
  recapSubtitle,
  type MonthRecap,
} from "@/features/current-month/month-recap";
import { ReconcileAccountsSheet } from "@/features/current-month/components/reconcile-accounts-sheet";
import {
  keepReconcileDraft,
  pendingReconcileResume,
} from "@/features/current-month/reconcile-draft";
import { SavingsDoneCard } from "@/features/current-month/components/savings-done-card";
import {
  currentBudgetPeriod,
  useCurrentMonth,
} from "@/features/current-month/current-month-queries";
import { heroPresentation } from "@/features/current-month/home-hero-presentation";
import { periodCaption } from "@/features/current-month/home-presentation";
import { useMovementEditor } from "@/features/current-month/use-movement-editor";
import type { PointedItem } from "@/features/current-month/use-pointing-notice";
import {
  usePendingCheck,
  useToggleCheck,
} from "@/features/budgets/toggle-check-mutation";

export default function HomeScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const fab = useFabOnScroll();
  const currentMonth = useCurrentMonth();
  const pull = usePullToRefresh(() => currentMonth.refresh());
  const [isCalculationVisible, setCalculationVisible] = useState(false);
  // Captured when the reconciliation opens, so each opening holds the budget
  // loaded at that moment — never one loaded later under the open sheet.
  const [reconcileBudgetId, setReconcileBudgetId] = useState<string | null>(
    null,
  );
  const [isAddOpen, setAddOpen] = useState(false);
  const [isRecapOpen, setRecapOpen] = useState(false);
  // The Bilan as it was opened: acknowledging it clears `recap` in the same
  // commit, and a sheet unmounted there would vanish instead of sliding away.
  const [shownRecap, setShownRecap] = useState<MonthRecap | null>(null);
  // A write made from « Voir le budget » leaves the list stale; the Bilan reads
  // its totals from it.
  useFocusEffect(
    useCallback(() => {
      void refetchStaleBudgetList();
    }, []),
  );
  const lastSeenRecap = useMonthRecapStore((state) => state.lastSeenKey);
  // `pulpe://add-expense` lands here rather than on a route of its own: the
  // sheet is the add-expense surface, and it belongs to this screen.
  const isAddRequested = useDeepLinkStore(
    (state) => state.isAddExpenseRequested,
  );
  const isAddVisible = isAddOpen || isAddRequested;
  // One slot for every piece of news, latest wins: three snackbars sharing the
  // same spot drew over each other, and the "Annuler" of a pointing vanished
  // under the "Ajouté" of the operation noted right after it. A failure names
  // its step — a pointing that never reached the server and an undo that did
  // not go back are two different pieces of news.
  const [notice, setNotice] = useState<HomeNotice | null>(null);
  const hero = useHeroColors();
  const push = usePushOnce();
  const showTabRoot = useShowTabRoot();
  // A rolled-back row reappearing is not an explanation, so the failure is said
  // out loud — and so is the success, because the row leaves the card either
  // way and the way back has to be offered while it is still obvious.
  const toggle = useToggleCheck(currentMonth.budgetId);
  const isPendingCheck = usePendingCheck(currentMonth.budgetId);
  const reminders = useReminderPriming();
  useWeeklyRecapSync(currentMonth);
  const isFocused = useIsFocused();
  // Same cached query the current month resolves against, so this costs nothing
  // extra — it only asks a different question of it.
  const budgets = useBudgetList();
  const hasMonthToPrepare =
    budgets.data !== undefined &&
    hasAvailableMonth(budgets.data, new Date(), currentMonth.payDayOfMonth);

  // The calendar month while the details are still on their way, so the app
  // bar does not change its title once they land on the same month. An empty
  // month names the period the user is living in, which the pay day can put on
  // another calendar month.
  const lived = currentBudgetPeriod(currentMonth.payDayOfMonth);
  const fallback =
    currentMonth.status === "empty"
      ? lived
      : { month: new Date().getMonth() + 1, year: new Date().getFullYear() };
  const month = currentMonth.details?.budget.month ?? fallback.month;
  const year = currentMonth.details?.budget.year ?? fallback.year;
  const monthName = formatMonthName(month, year, locale);
  const period = getBudgetPeriodDates(month, year, currentMonth.payDayOfMonth);
  const editor = useMovementEditor(
    currentMonth.budgetId,
    currentMonth.currency,
    period,
  );
  // Invited only on a quiet home: nothing else open, and the month loaded.
  const feedback = useAutomaticFeedbackPrompt({
    isReady: currentMonth.status === "ready" || currentMonth.status === "empty",
    isBlocked:
      !isFocused ||
      isAddVisible ||
      isCalculationVisible ||
      isRecapOpen ||
      reconcileBudgetId !== null ||
      editor.isOpen ||
      reminders.isVisible,
  });
  // The account lives in the bar, in every state: an empty or failed month
  // used to drop the header with it, and with it the only way to the
  // settings — sign out, pay day, the very setting that can empty a month.
  // The eye only where there is an amount to hide.
  const headerFor = (caption: string | undefined, hasAmounts: boolean) => (
    <NavTitle title={capitalizeFirst(monthName, locale)} caption={caption}>
      {hasAmounts && <AmountsToggleAction />}
      <AccountAction onPress={() => push("/settings")} />
    </NavTitle>
  );

  function noticeMessage(current: HomeNotice | null): string {
    switch (current?.kind) {
      case "pointed":
        return t("home.checking.pointed", { name: current.item.name });
      case "failure":
        return t(`home.checking.${current.step}Failure`);
      case "added":
        return t("home.movements.added");
      case "reconciled":
        return t("home.reconcile.recorded");
      case "reconcileFailure":
        return t("budgets.mutations.activity.error");
      default:
        return "";
    }
  }

  function noticeAction(current: HomeNotice | null) {
    if (current?.kind === "pointed") {
      return {
        label: t("common.cancel"),
        onPress: () => {
          setNotice(null);
          void toggle
            .mutateAsync(current.item)
            .catch(() => setNotice({ kind: "failure", step: "undo" }));
        },
      };
    }
    if (current?.kind === "failure") {
      return { label: t("common.close"), onPress: () => setNotice(null) };
    }
    return undefined;
  }

  // Ready, and the details of the budget the screen names: anything less is
  // no balance to hold an account against.
  const details = currentMonth.details;
  const loadedMonth =
    currentMonth.status === "ready" &&
    currentMonth.viewModel !== null &&
    details?.budget.id === currentMonth.budgetId
      ? { details, viewModel: currentMonth.viewModel }
      : null;
  // A lock took « Comparer avec mes comptes » away mid-way: it opens again on
  // the month it was made on, with what was typed.
  // Checked once per loaded month; a draft from another month is dropped.
  const loadedBudgetId = loadedMonth?.details.budget.id ?? null;
  const [resumeCheckedFor, setResumeCheckedFor] = useState<string | null>(null);
  if (loadedBudgetId !== null && loadedBudgetId !== resumeCheckedFor) {
    setResumeCheckedFor(loadedBudgetId);
    const pending = pendingReconcileResume();
    if (pending === loadedBudgetId) setReconcileBudgetId(loadedBudgetId);
    else if (pending !== null) keepReconcileDraft(null);
  }
  const reconcileMonth =
    loadedMonth !== null && loadedMonth.details.budget.id === reconcileBudgetId
      ? {
          realized: loadedMonth.viewModel.realized,
          available: loadedMonth.viewModel.metrics.remaining,
          budgetLines: loadedMonth.details.budgetLines,
          transactions: loadedMonth.details.transactions,
          separatedAccounts: loadedMonth.details.separatedAccounts,
          period: {
            month: loadedMonth.details.budget.month,
            year: loadedMonth.details.budget.year,
          },
        }
      : null;

  // The second child of every branch below, so the same sheet instance — and a
  // write it still holds — lives through a load, a failure or an empty month,
  // with the notice that reports its outcome.
  const persistent = (
    <>
      <ReconcileAccountsSheet
        key="reconcile-accounts"
        isVisible={reconcileBudgetId !== null}
        onDismiss={() => setReconcileBudgetId(null)}
        onRecorded={() => {
          setReconcileBudgetId(null);
          setNotice({ kind: "reconciled" });
        }}
        onRecordFailed={() => setNotice({ kind: "reconcileFailure" })}
        // Only read while open, which takes a captured budget.
        budgetId={reconcileBudgetId ?? ""}
        month={reconcileMonth}
        currency={currentMonth.currency}
      />
      {/* The server flips whatever state it holds, so taking the pointing back
          is the very same call a second time. */}
      <Notice
        clearsFab
        visible={notice !== null}
        onDismiss={() => setNotice(null)}
        action={noticeAction(notice)}
      >
        {noticeMessage(notice)}
      </Notice>
    </>
  );

  if (currentMonth.status === "loading") {
    return (
      <>
        <View
          style={[styles.screen, { backgroundColor: theme.colors.background }]}
        >
          {headerFor(undefined, false)}
          <ScrollView contentContainerStyle={styles.scroll}>
            <HomeHeroSkeleton />
          </ScrollView>
        </View>
        {persistent}
      </>
    );
  }

  if (currentMonth.status === "failed") {
    return (
      <>
        <View
          style={[styles.screen, { backgroundColor: theme.colors.background }]}
        >
          {headerFor(undefined, false)}
          <PlaceholderScreen
            icon="cloud-off-outline"
            title={t("home.states.loadErrorTitle")}
            hint={t("home.states.loadErrorHint")}
            action={{
              label: t("common.retry"),
              onPress: () => void currentMonth.refresh(),
            }}
          />
        </View>
        {persistent}
      </>
    );
  }

  if (currentMonth.status === "empty" || currentMonth.viewModel === null) {
    return (
      <>
        <View
          style={[styles.screen, { backgroundColor: theme.colors.background }]}
        >
          {headerFor(
            t("home.noBudget.period", {
              start: formatDayMonthShort(period.startDate, locale),
              end: formatDayMonthShort(period.endDate, locale),
            }),
            false,
          )}
          <HomeNoBudgetView
            month={month}
            year={year}
            monthName={monthName}
            currency={currentMonth.currency}
          />
        </View>
        {persistent}
      </>
    );
  }

  const { viewModel, currency } = currentMonth;
  const presentation = heroPresentation({
    estimatedBalance: viewModel.metrics.remaining,
    fallbackPlannedBalance: viewModel.plannedRemaining,
    trajectory: viewModel.trajectory,
  });
  const openedRecap =
    budgets.data === undefined
      ? null
      : monthRecap({ month, year }, budgets.data, viewModel.metrics.rollover);
  const recap =
    openedRecap !== null && openedRecap.key !== lastSeenRecap
      ? openedRecap
      : null;
  const recapMonth =
    recap === null ? "" : formatMonthName(recap.month, recap.year, locale);
  // Closing has to answer both openers, or a deep-linked sheet reopens itself.
  function closeAdd() {
    setAddOpen(false);
    consumeAddExpenseRequest();
  }

  const openBudget =
    currentMonth.budgetId === null
      ? undefined
      : () => push(`/budget/${currentMonth.budgetId}`);
  const transactions = currentMonth.details?.transactions ?? [];
  const lineNames = new Map(
    (currentMonth.details?.budgetLines ?? []).map((line) => [
      line.id,
      line.name,
    ]),
  );
  // The first month of an account with nothing recorded: no plot to read yet,
  // and « Pour bien démarrer » stands in for « À faire ». Months prepared ahead
  // do not end it, a month already lived does.
  const isFirstMonthStart =
    transactions.length === 0 &&
    !(currentMonth.details?.separatedAccounts ?? []).some(
      (account) => account.transactions.length > 0,
    ) &&
    budgets.data !== undefined &&
    !budgets.data.some(
      (budget) =>
        compareBudgetPeriods(
          { month: budget.month ?? month, year: budget.year ?? year },
          { month, year },
        ) < 0,
    );

  function pointItem(item: PointedItem, wasPointed = false) {
    // Doing it explains it better than the tip ever could.
    dismissTip("checking");
    // Per call: `mutate`'s callbacks belong to the latest call alone, so
    // pointing two operations quickly lost the first one's answer.
    void toggle.mutateAsync(item).then(
      () => {
        hapticSuccess();
        if (wasPointed) {
          // Its « Annuler » would point the movement again.
          setNotice((current) =>
            current?.kind === "pointed" ? null : current,
          );
          return;
        }
        setNotice({ kind: "pointed", item });
        // Offered here and nowhere else: a reminder to point is worth
        // something only to someone who has just found out what pointing does.
        reminders.offer();
      },
      () => {
        hapticFailure();
        setNotice({ kind: "failure", step: "point" });
      },
    );
  }

  function openItem(item: PointedItem) {
    const transaction =
      item.source === "transaction"
        ? transactions.find((candidate) => candidate.id === item.sourceId)
        : undefined;
    if (transaction !== undefined) editor.edit(transaction);
    else openBudget?.();
  }

  return (
    <>
      {/* The app bar carries the status bar inset; asking the safe area for
          the top edge too would double it. */}
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {headerFor(periodCaption(t, viewModel.periodProgress), true)}
        <ScrollView
          contentContainerStyle={styles.scroll}
          {...fab.scrollProps}
          refreshControl={
            <RefreshControl
              {...pull}
              colors={[hero.surface]}
              progressBackgroundColor={hero.ink}
            />
          }
        >
          <HomeHeroCard
            presentation={presentation}
            trajectory={viewModel.trajectory}
            period={period}
            currency={currency}
            overrunCount={viewModel.driftLines.length}
            startsFresh={isFirstMonthStart}
            onPressCalculation={() => setCalculationVisible(true)}
            onCover={
              currentMonth.budgetId !== null &&
              shouldOfferWithdrawal({
                available: viewModel.metrics.remaining,
                viewedPeriod: { year, month },
                payDayOfMonth: currentMonth.payDayOfMonth,
              })
                ? () => push(`/budget/${currentMonth.budgetId}?cover=1`)
                : undefined
            }
          />

          <View style={styles.content}>
            {isFirstMonthStart ? (
              <HomeStartCard
                uncheckedNames={[
                  ...viewModel.uncheckedItems,
                  ...viewModel.separatedToPoint.flatMap(({ items }) => items),
                ].map((item) => item.name)}
                uncheckedCount={viewModel.uncheckedCount}
                onAddFirstExpense={() => setAddOpen(true)}
                onPoint={() => push("/to-point")}
              />
            ) : (
              <View style={styles.checking}>
                {viewModel.uncheckedCount > 0 && (
                  <Tooltip
                    id="checking"
                    icon="check-circle-outline"
                    title={t("home.checking.tooltipTitle")}
                    message={t("home.checking.tooltipMessage")}
                  />
                )}
                <HomeTodoCard
                  items={viewModel.uncheckedItems}
                  uncheckedCount={viewModel.uncheckedCount}
                  uncheckedMovementCount={viewModel.uncheckedMovementCount}
                  drifts={viewModel.driftLines}
                  currency={currency}
                  isPending={isPendingCheck}
                  onPoint={() => push("/to-point")}
                  onPointItem={(item) => pointItem(item)}
                  onOpenItem={openItem}
                  onCatchUp={() =>
                    push(`/budget/${currentMonth.budgetId}?checked=over`)
                  }
                  recap={
                    recap === null
                      ? undefined
                      : {
                          title: t("home.recap.rowTitle", {
                            month: capitalizeFirst(recapMonth, locale),
                          }),
                          subtitle: recapSubtitle(
                            t,
                            recap,
                            formatMonthName(recap.openedMonth, year, locale),
                            (value) => formatCurrency(value, currency),
                          ),
                        }
                  }
                  onOpenRecap={() => {
                    setShownRecap(recap);
                    setRecapOpen(true);
                  }}
                />
              </View>
            )}

            {viewModel.driftLines.length === 0 &&
              viewModel.savings.isComplete && (
                <SavingsDoneCard
                  amount={viewModel.savings.totalRealized}
                  currency={currency}
                  onPress={() => showTabRoot("goals")}
                />
              )}

            {transactions.length > 0 && (
              <RecentMovementsSection
                transactions={latestMovements(transactions)}
                lineNames={lineNames}
                currency={currency}
                isPending={(transaction) =>
                  isPendingCheck({
                    source: "transaction",
                    sourceId: transaction.id,
                  })
                }
                onToggle={(transaction) =>
                  pointItem(
                    {
                      source: "transaction",
                      sourceId: transaction.id,
                      name: transaction.name,
                    },
                    transaction.checkedAt !== null,
                  )
                }
                onEdit={editor.edit}
                onViewAll={() => push("/movements")}
              />
            )}

            {hasMonthToPrepare && (
              <ActionButton
                variant="text"
                icon="calendar-plus"
                onPress={() => router.push("/budget/create")}
                style={styles.prepare}
              >
                {t("home.prepareNextMonth")}
              </ActionButton>
            )}
          </View>
        </ScrollView>

        {/* Hidden while a sheet is up, where it would sit over the form it just
          opened. */}
        {!isAddVisible &&
          !isCalculationVisible &&
          !isRecapOpen &&
          reconcileBudgetId === null &&
          !editor.isOpen &&
          !reminders.isVisible &&
          feedback.promptNumber === null && (
            <FAB
              testID="home-add-entry"
              visible={fab.isFabVisible}
              icon="plus"
              color={theme.colors.onPrimary}
              style={[styles.fab, { backgroundColor: theme.colors.primary }]}
              onPress={() => setAddOpen(true)}
              accessibilityLabel={t("home.addAccessibility")}
            />
          )}

        {/* The calculation hands over to the reconciliation rather than
          stacking a second modal on itself: one sheet at a time. */}
        <CalculationSheet
          isVisible={isCalculationVisible}
          onDismiss={() => setCalculationVisible(false)}
          viewModel={viewModel}
          presentation={presentation}
          budgetLines={currentMonth.details?.budgetLines ?? []}
          transactions={transactions}
          currency={currency}
          month={month}
          year={year}
          budgets={budgets.data ?? []}
          periodEnd={period.endDate}
          onReconcile={
            loadedMonth === null
              ? undefined
              : () => {
                  setCalculationVisible(false);
                  setReconcileBudgetId(loadedMonth.details.budget.id);
                }
          }
        />

        {shownRecap !== null && (
          <MonthRecapSheet
            isVisible={isRecapOpen}
            onDismiss={() => setRecapOpen(false)}
            recap={shownRecap}
            currency={currency}
            budgets={budgets.data ?? []}
            onAcknowledge={() => {
              setRecapOpen(false);
              acknowledgeMonthRecap(shownRecap.key);
            }}
            onShowBudget={() => {
              setRecapOpen(false);
              push(`/budget/${shownRecap.budgetId}`);
            }}
          />
        )}

        <NotificationPrimeSheet
          isVisible={reminders.isVisible}
          onDismiss={reminders.dismiss}
          onEnable={reminders.enable}
        />

        {feedback.promptNumber !== null && (
          <FeedbackSheet
            onDismiss={feedback.dismiss}
            source={{ kind: "automatic", promptNumber: feedback.promptNumber }}
          />
        )}

        {currentMonth.budgetId !== null && (
          <TransactionSheet
            isVisible={isAddVisible}
            onDismiss={closeAdd}
            budgetId={currentMonth.budgetId}
            currency={currency}
            period={period}
            source="add_button"
            onSaved={() => {
              closeAdd();
              setNotice({ kind: "added" });
            }}
          />
        )}
        {editor.element}
      </View>
      {persistent}
    </>
  );
}

type HomeNotice =
  | { kind: "pointed"; item: PointedItem }
  | { kind: "failure"; step: "point" | "undo" }
  | { kind: "added" }
  | { kind: "reconciled" }
  | { kind: "reconcileFailure" };

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: {
    gap: SPACING.lg,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.lg,
    paddingBottom: FAB_CLEARANCE,
  },
  checking: { gap: SPACING.md },
  prepare: { alignSelf: "center" },
  fab: {
    position: "absolute",
    right: SPACING.md,
    bottom: SPACING.md,
    borderRadius: RADIUS.full,
  },
});

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import Animated, { LinearTransition } from "react-native-reanimated";
import {
  BudgetFormulas,
  getBudgetPeriodForDate,
  type SupportedCurrency,
  type Transaction,
} from "pulpe-shared";
import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { BackHandler, RefreshControl, StyleSheet, View } from "react-native";
import { Button, Searchbar, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { usePushOnce } from "@/core/navigation/push-once";
import {
  ContentZone,
  HeroAppBar,
  HeroAppBarAction,
  HeroZone,
} from "@/core/ui/hero";
import { LedgerSegment } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { armTip, dismissTip, useIsTipArmed } from "@/core/tips/tips-store";
import { Tooltip } from "@/core/tips/tooltip";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { useTranslation } from "@/core/i18n/locale-store";
import { formatDayMonth, formatMonthName } from "@/core/ui/date-format";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import {
  FAB_CLEARANCE,
  SCREEN_PADDING,
  SPACING,
  SPRING,
} from "@/core/ui/theme";
import { tagSummary } from "@/features/tags/tag-selection";
import { useTags } from "@/features/tags/tag-queries";
import { useUserSettings } from "@/core/user-settings/user-settings-queries";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import {
  budgetsInPeriodOrder,
  budgetTiming,
} from "@/features/budgets/budget-list-selectors";
import {
  invalidateBudgetData,
  useBudgetDetails,
  useBudgetPeriods,
} from "@/features/budgets/budget-queries";
import {
  usePendingCheck,
  useToggleCheck,
} from "@/features/budgets/toggle-check-mutation";
import {
  checkedCounts,
  DEFAULT_FILTERS,
  type DetailsFilters,
  detailsSections,
  freeTransactions,
  pointedAllocatedTransactions,
  type PointedAllocatedItem,
  separatedSections,
  type SeparatedSectionView,
  kindCounts,
  type LineItem,
} from "@/features/budget-details/budget-details-selectors";
import {
  BudgetDetailHero,
  BudgetDetailSkeleton,
} from "@/features/budget-details/components/budget-detail-hero";
import {
  BudgetDetailOverlays,
  type BudgetDetailOverlaysHandle,
} from "@/features/budget-details/components/budget-detail-overlays";
import { monthOf } from "@/features/budget-details/month-impact";
import { linkedCounterpart } from "@/features/budget-details/linked-counterpart";
import { useNetWorth } from "@/features/net-worth/net-worth-queries";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { FEATURE_FLAGS } from "pulpe-shared";
import { BudgetLineRow } from "@/features/budget-details/components/budget-line-row";
import { SeparatedAccountHeader } from "@/features/budget-details/components/separated-account-section";
import { DeleteMonthAction } from "@/features/budget-details/components/delete-month-action";
import { DetailsFilterBar } from "@/features/budget-details/components/details-filter-bar";
import {
  periodProgress,
  periodSubtitle,
  upcomingReportMonth,
} from "@/features/budget-details/month-period";
import { UpcomingBanner } from "@/features/budget-details/components/upcoming-banner";
import { MonthPager } from "@/features/budget-details/components/month-pager";
import { TightMonthCard } from "@/features/budget-details/savings-withdrawal/components/tight-month-card";
import {
  dismissWithdrawal,
  isWithdrawalDismissed,
  shouldOfferWithdrawal,
} from "@/features/budget-details/savings-withdrawal/withdrawal-gate";
import { TransactionRow } from "@/features/budget-details/components/transaction-row";
import { buildCurrentMonthViewModel } from "@/features/current-month/current-month-view-model";

const FALLBACK_CURRENCY: SupportedCurrency = "CHF";

type ToggleCheck = ReturnType<typeof useToggleCheck>;
type ToggleTarget = Parameters<ToggleCheck["mutateAsync"]>[0];

interface UndoContext {
  overlays: RefObject<BudgetDetailOverlaysHandle | null>;
  latestToggle: RefObject<number>;
  toggle: ToggleCheck;
}

/**
 * Offers "Annuler" on a pointing, and offers it again after a failed undo.
 * Module scope on purpose: a function that calls itself inside the screen makes
 * the React Compiler give up on the whole component (`PruneHoistedContexts`).
 */
function offerUndo(context: UndoContext, target: ToggleTarget, name: string) {
  context.overlays.current?.showPointed({
    name,
    undo: () => {
      const undoId = ++context.latestToggle.current;
      void context.toggle.mutateAsync(target).catch(() => {
        context.overlays.current?.showToggleFailure();
        if (undoId === context.latestToggle.current) {
          offerUndo(context, target, name);
        }
      });
    },
  });
}

/**
 * The month flattened into rows, because a budget grows without bound in two
 * directions at once — envelopes and loose operations — and mounting all of
 * both to show a screenful is what makes an old account open slowly.
 */
type DetailRow =
  | { key: string; kind: "header"; titleKey: string; count: number }
  | { key: string; kind: "separatedHeader"; view: SeparatedSectionView }
  | ({ key: string; kind: "line"; item: LineItem } & SegmentPosition)
  | ({
      key: string;
      kind: "transaction";
      transaction: Transaction;
      /** Set on an allocated operation, named under its date. */
      envelopeName?: string;
    } & SegmentPosition);

/** Where a row falls in its section's card: which corners it carries. */
interface SegmentPosition {
  isFirst: boolean;
  isLast: boolean;
}

function position(index: number, count: number): SegmentPosition {
  return { isFirst: index === 0, isLast: index === count - 1 };
}

function detailRows(
  sections: ReturnType<typeof detailsSections>,
  pointedAllocated: PointedAllocatedItem[],
  free: Transaction[],
  separated: SeparatedSectionView[],
): DetailRow[] {
  const rows: DetailRow[] = sections.flatMap((section) => [
    {
      key: `header-${section.kind}`,
      kind: "header" as const,
      titleKey: `budgets.detail.filters.${section.kind}`,
      count: section.items.length,
    },
    ...section.items.map((item, index) => ({
      key: item.line.id,
      kind: "line" as const,
      item,
      ...position(index, section.items.length),
    })),
  ]);

  if (pointedAllocated.length > 0) {
    rows.push({
      key: "header-pointed-allocated",
      kind: "header",
      titleKey: "budgets.detail.sections.pointedAllocated",
      count: pointedAllocated.length,
    });
    pointedAllocated.forEach(({ transaction, envelopeName }, index) => {
      rows.push({
        key: transaction.id,
        kind: "transaction",
        transaction,
        envelopeName,
        ...position(index, pointedAllocated.length),
      });
    });
  }

  if (free.length > 0) {
    rows.push({
      key: "header-free",
      kind: "header",
      titleKey: "budgets.detail.sections.free",
      count: free.length,
    });
    free.forEach((transaction, index) => {
      rows.push({
        key: transaction.id,
        kind: "transaction",
        transaction,
        ...position(index, free.length),
      });
    });
  }

  // Under the budget's own rows, in the server's order, flag or not.
  for (const view of separated) {
    rows.push({
      key: `separated-${view.accountId}`,
      kind: "separatedHeader",
      view,
    });
    const lines = view.sections.flatMap((section) => section.items);
    const loose = [
      ...view.pointedAllocated.map(({ transaction, envelopeName }) => ({
        transaction,
        envelopeName,
      })),
      ...view.free.map((transaction) => ({
        transaction,
        envelopeName: undefined,
      })),
    ];
    const total = lines.length + loose.length;
    lines.forEach((item, index) =>
      rows.push({
        key: item.line.id,
        kind: "line",
        item,
        ...position(index, total),
      }),
    );
    loose.forEach(({ transaction, envelopeName }, index) =>
      rows.push({
        key: transaction.id,
        kind: "transaction",
        transaction,
        envelopeName,
        ...position(lines.length + index, total),
      }),
    );
  }

  return rows;
}

/**
 * Pointing an outflow that absorbed less than it planned: the moment the
 * "budget protégé" rule becomes visible, because the envelope keeps its planned
 * amount instead of shrinking to what was spent.
 */
function isPessimistic(item: LineItem): boolean {
  return (
    !item.isChecked &&
    item.line.kind !== "income" &&
    item.consumption.allocated > 0 &&
    item.line.amount > item.consumption.allocated
  );
}

export default function BudgetDetailScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const hero = useHeroColors();
  const push = usePushOnce();
  const { locale, t } = useTranslation();
  // The search bar replaces the app bar, and unlike the app bar it does not
  // inset itself against the status bar.
  const insets = useSafeAreaInsets();
  const settings = useUserSettings();
  const details = useBudgetDetails(id);
  const viewedBudget = details.data?.budget;
  const budgetPeriods = useBudgetPeriods(viewedBudget?.year ?? null);
  const boundaryPeriods = useBudgetPeriods(
    viewedBudget === undefined
      ? null
      : viewedBudget.month === 1
        ? viewedBudget.year - 1
        : viewedBudget.month === 12
          ? viewedBudget.year + 1
          : null,
  );
  const tags = useTags();
  const linkedAssets = useNetWorth(useFeatureFlag(FEATURE_FLAGS.NET_WORTH));
  const payDayOfMonth = settings.data?.payDayOfMonth ?? null;
  // A month that has not started reads as a projection: nothing to point, nothing over.
  const progress =
    viewedBudget === undefined
      ? null
      : periodProgress(
          viewedBudget.month,
          viewedBudget.year,
          payDayOfMonth,
          new Date(),
        );
  const isUpcoming = progress !== null && progress.startsIn !== null;
  const toggle = useToggleCheck(id);
  const isPendingCheck = usePendingCheck(id);
  const pull = usePullToRefresh(invalidateBudgetData);

  // Per call: `mutate`'s callbacks belong to the latest call alone, so a
  // failure on a row pointed just before another went unsaid. A pointing gets
  // its "Annuler": under "À pointer" the row leaves the list, and a stray swipe
  // otherwise sends it out of sight with nothing to say where it went.
  // A later tap supersedes that notice: its "Annuler" would flip the row the
  // wrong way once the row was unpointed again.
  // A failed undo puts its "Annuler" back behind the error, as a failed restore
  // does after a deletion: the row is still pointed, and under "À pointer" out
  // of sight, so the notice is the only way left to ask again.
  const overlays = useRef<BudgetDetailOverlaysHandle>(null);
  const latestToggle = useRef(0);
  function pointWithUndo(
    target: ToggleTarget,
    name: string,
    isPointing: boolean,
  ) {
    const toggleId = ++latestToggle.current;
    overlays.current?.showPointed(null);
    void toggle.mutateAsync(target).then(
      () => {
        if (isPointing && toggleId === latestToggle.current) {
          offerUndo({ overlays, latestToggle, toggle }, target, name);
        }
      },
      () => overlays.current?.showToggleFailure(),
    );
  }
  const [chosenFilters, setFilters] = useState<DetailsFilters>(DEFAULT_FILTERS);
  const filters: DetailsFilters = useMemo(
    () => (isUpcoming ? { ...chosenFilters, checked: "all" } : chosenFilters),
    [isUpcoming, chosenFilters],
  );
  const [isSearchVisible, setSearchVisible] = useState(false);
  const [isCardDismissed, setCardDismissed] = useState(() =>
    isWithdrawalDismissed(id),
  );
  const isPessimisticTipArmed = useIsTipArmed("pessimistic-check");

  // Back closes the search before it leaves the screen — on Android that is
  // what the button means while any overlay is open, and losing the whole
  // screen because you wanted to stop filtering is a bad trade.
  //
  // `useFocusEffect`, not `useEffect`: handlers are a global LIFO stack, and
  // this one answers `true`. Left subscribed while a filtered row pushes the
  // line detail, it ate the back press meant for that child screen — the exit
  // this app has, since predictive back is off.
  useFocusEffect(
    useCallback(() => {
      if (!isSearchVisible) return;
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          setFilters((current) => ({ ...current, search: "" }));
          setSearchVisible(false);
          return true;
        },
      );
      return () => subscription.remove();
    }, [isSearchVisible, setFilters]),
  );

  const currency = settings.data?.currency ?? FALLBACK_CURRENCY;
  const sections = useMemo(
    () =>
      details.data === undefined
        ? []
        : detailsSections(
            details.data.budgetLines,
            details.data.transactions,
            filters,
          ),
    [details.data, filters],
  );
  const free = useMemo(
    () =>
      details.data === undefined
        ? []
        : freeTransactions(details.data.transactions, filters),
    [details.data, filters],
  );
  const pointedAllocated = useMemo(
    () =>
      details.data === undefined
        ? []
        : pointedAllocatedTransactions(
            details.data.budgetLines,
            details.data.transactions,
            filters,
          ),
    [details.data, filters],
  );
  const separated = useMemo(
    () =>
      details.data === undefined
        ? []
        : separatedSections(details.data.separatedAccounts, filters),
    [details.data, filters],
  );
  const bothSides = useMemo(
    () => (details.data === undefined ? null : monthOf(details.data)),
    [details.data],
  );
  const counts = useMemo(
    () =>
      bothSides === null
        ? { all: 0, income: 0, saving: 0, expense: 0 }
        : kindCounts(bothSides.lines, bothSides.transactions, filters.checked),
    [bothSides, filters.checked],
  );
  const stateCounts = useMemo(
    () =>
      bothSides === null
        ? { unchecked: 0, all: 0, over: 0 }
        : checkedCounts(bothSides.lines, bothSides.transactions, filters.kind),
    [bothSides, filters.kind],
  );
  // The catch-up plan ignores separated accounts: an overrun there leaves that account, not the disponible.
  const canCatchUp = useMemo(
    () =>
      details.data !== undefined &&
      checkedCounts(
        details.data.budgetLines,
        details.data.transactions,
        filters.kind,
      ).over > 0,
    [details.data, filters.kind],
  );
  // The dashboard's own view model, reused whole: the realized sheet asks the
  // same question of any budget, not only of the month being lived in.
  const viewModel = useMemo(
    () =>
      details.data === undefined
        ? null
        : buildCurrentMonthViewModel(details.data, {
            now: new Date(),
            payDayOfMonth,
          }),
    [details.data, payDayOfMonth],
  );

  // The forest bar is there from the first frame, whatever the data says: the
  // screen does not change colour under the user's thumb when it lands.
  const pendingBar = <HeroAppBar title="" onBack={() => router.back()} />;

  if (details.isPending || settings.isPending) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {pendingBar}
        <HeroZone>
          <BudgetDetailSkeleton />
        </HeroZone>
        <ContentZone>
          <View />
        </ContentZone>
      </View>
    );
  }

  if (
    (details.isError && details.data === undefined) ||
    (settings.isError && settings.data === undefined)
  ) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {pendingBar}
        <PlaceholderScreen
          icon="cloud-off-outline"
          title={t("budgets.detail.loadErrorTitle")}
          hint={t("budgets.detail.loadErrorHint")}
          action={{
            label: t("common.retry"),
            onPress: () =>
              void Promise.all([details.refetch(), settings.refetch()]),
          }}
        />
      </View>
    );
  }

  if (details.data === undefined) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {pendingBar}
        <PlaceholderScreen
          icon="calendar-remove-outline"
          title={t("budgets.detail.missingTitle")}
          hint={t("budgets.detail.missingHint")}
          action={{ label: t("common.back"), onPress: () => router.back() }}
        />
      </View>
    );
  }

  const { budget } = details.data;
  const metrics = BudgetFormulas.calculateAllMetrics(
    details.data.budgetLines,
    details.data.transactions,
    budget.rollover ?? 0,
  );
  const rows = detailRows(sections, pointedAllocated, free, separated);
  const isTight = shouldOfferWithdrawal({
    available: metrics.remaining,
    viewedPeriod: { year: budget.year, month: budget.month },
    payDayOfMonth,
    isDismissed: isCardDismissed,
  });
  // Only a plan can be deleted: the month being lived in and the past are kept.
  // The live period follows the payday rule; the server enforces the same cut.
  const isFutureMonth =
    budgetTiming(budget, getBudgetPeriodForDate(new Date(), payDayOfMonth)) ===
    "future";
  const months = budgetsInPeriodOrder([
    ...(budgetPeriods.data ?? []),
    ...(boundaryPeriods.data ?? []),
  ]);

  // The month and its year, whatever the rail under the bar says: the rail
  // scrolls, and the bar is what still names the page once it has.
  const monthName = formatMonthName(budget.month, budget.year, locale);
  const monthTitle = `${monthName.charAt(0).toLocaleUpperCase(locale)}${monthName.slice(1)} ${budget.year}`;
  // Mid-sentence, the month keeps the casing its language gives it.
  const monthInSentence = `${monthName} ${budget.year}`;
  const liveMonth = getBudgetPeriodForDate(new Date(), payDayOfMonth).month;
  const reportMonth =
    progress === null ? null : upcomingReportMonth(budget.month, progress);
  const projectedReportMonth =
    reportMonth === null
      ? null
      : formatMonthName(reportMonth, budget.year, locale);
  const periodLine =
    progress === null
      ? ""
      : periodSubtitle(progress, (date) => formatDayMonth(date, locale), t);

  // Leaving the search puts the whole list back: a term left behind would keep
  // filtering it from a field the user can no longer see.
  function closeSearch() {
    setFilters({ ...filters, search: "" });
    setSearchVisible(false);
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {/* Searching takes over the app bar rather than adding a row under it:
          that is where Android has always put it, and the row version pushed
          the first line of data off the bottom of the screen. */}
      {isSearchVisible ? (
        <View style={{ paddingTop: insets.top }}>
          <Searchbar
            mode="view"
            autoFocus
            placeholder={t("budgets.detail.search")}
            value={filters.search}
            onChangeText={(search) => setFilters({ ...filters, search })}
            icon="arrow-left"
            onIconPress={closeSearch}
            searchAccessibilityLabel={t("common.back")}
            clearAccessibilityLabel={t("common.clearText")}
            // Clearing the field is not leaving the search — only the arrow is,
            // and it is the one that puts the full list back.
            onClearIconPress={() => setFilters({ ...filters, search: "" })}
          />
        </View>
      ) : (
        <HeroAppBar title={monthTitle} onBack={() => router.back()}>
          <HeroAppBarAction
            icon="magnify"
            accessibilityLabel={t("budgets.detail.search")}
            onPress={() => setSearchVisible(true)}
          />
          <HeroAppBarAction
            icon="chart-bar"
            accessibilityLabel={t("budgets.detail.tracking")}
            onPress={() => overlays.current?.showRealizedBalance()}
          />
          <DeleteMonthAction
            budgetId={budget.id}
            monthTitle={monthInSentence}
            currency={currency}
            isAllowed={isFutureMonth}
            liveMonthName={formatMonthName(liveMonth, budget.year, locale)}
          />
        </HeroAppBar>
      )}

      {months.length > 1 && (
        // Opaque and above the list, so the content passes under it rather than
        // through it: the forest of the bar, extended by one row of tabs.
        <View style={styles.pager}>
          <MonthPager
            months={months}
            currentBudgetId={id}
            // Replace rather than push: the rail is one screen the user moves
            // sideways in, not a stack of months to back out of one by one.
            onSelect={(budgetId) => router.replace(`/budget/${budgetId}`)}
          />
        </View>
      )}

      <Animated.FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        // On the cells, where the list places them: pointing a line moves it
        // from "À pointer" to "Pointé", and that move is what animates. A
        // `layout` on a view inside a row never fired — within its own cell
        // the row does not move. `layout`, never `entering`: the row exists
        // either way, and an `entering` animation takes it out of flow while it
        // plays, which in this app once left a whole screen drawing over its
        // own chrome.
        itemLayoutAnimation={LinearTransition.springify(
          SPRING.duration,
        ).dampingRatio(SPRING.dampingRatio)}
        style={{ backgroundColor: theme.colors.background }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            {...pull}
            colors={[hero.surface]}
            progressBackgroundColor={hero.ink}
          />
        }
        renderItem={({ item: row }) => {
          if (row.kind === "header") {
            return (
              <View style={styles.sectionHeader}>
                <SectionHeader title={t(row.titleKey)} count={row.count} />
              </View>
            );
          }
          if (row.kind === "separatedHeader") {
            return (
              <View style={styles.sectionHeader}>
                <SeparatedAccountHeader
                  accountName={row.view.accountName}
                  income={row.view.income}
                  expenses={row.view.expenses}
                  currency={currency}
                />
              </View>
            );
          }
          if (row.kind === "transaction") {
            return (
              <LedgerSegment isFirst={row.isFirst} isLast={row.isLast}>
                <TransactionRow
                  transaction={row.transaction}
                  currency={currency}
                  isSyncing={isPendingCheck({
                    source: "transaction",
                    sourceId: row.transaction.id,
                  })}
                  tagSummary={tagSummary(
                    row.transaction.tagIds ?? [],
                    tags.data ?? [],
                  )}
                  envelopeName={row.envelopeName}
                  // An allocated operation opens its envelope: that is what
                  // explains the allocation, the operation is one tap further.
                  onPress={() =>
                    row.transaction.budgetLineId !== null
                      ? push(
                          `/budget/${id}/line/${row.transaction.budgetLineId}`,
                        )
                      : overlays.current?.editTransaction(row.transaction)
                  }
                  onLongPress={(anchor) =>
                    overlays.current?.showTransactionMenu(
                      row.transaction,
                      anchor,
                    )
                  }
                  onToggle={() =>
                    pointWithUndo(
                      {
                        source: "transaction",
                        sourceId: row.transaction.id,
                      },
                      row.transaction.name,
                      row.transaction.checkedAt == null,
                    )
                  }
                />
              </LedgerSegment>
            );
          }
          return (
            <LedgerSegment isFirst={row.isFirst} isLast={row.isLast}>
              <BudgetLineRow
                item={row.item}
                currency={currency}
                isSyncing={isPendingCheck({
                  source: "budgetLine",
                  sourceId: row.item.line.id,
                })}
                tagSummary={tagSummary(
                  row.item.line.tagIds ?? [],
                  tags.data ?? [],
                )}
                counterpart={linkedCounterpart(
                  row.item.line,
                  linkedAssets.data?.assets ?? [],
                )}
                onPress={() => {
                  dismissTip("gestures");
                  push(`/budget/${id}/line/${row.item.line.id}`);
                }}
                onToggle={() => {
                  dismissTip("gestures");
                  if (isPessimistic(row.item)) armTip("pessimistic-check");
                  pointWithUndo(
                    { source: "budgetLine", sourceId: row.item.line.id },
                    row.item.line.name,
                    row.item.line.checkedAt == null,
                  );
                }}
              />
            </LedgerSegment>
          );
        }}
        ListEmptyComponent={
          <Text
            variant="bodyMedium"
            style={[
              styles.empty,
              styles.gutter,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {filters.search !== "" || filters.kind !== "all"
              ? t("budgets.detail.noResults")
              : filters.checked === "unchecked"
                ? t("budgets.detail.allChecked")
                : filters.checked === "over"
                  ? t("budgets.detail.noOver")
                  : t("budgets.detail.noResults")}
          </Text>
        }
        ListHeaderComponent={
          <View>
            <Text
              variant="bodyMedium"
              style={[styles.period, { color: theme.colors.onSurfaceVariant }]}
            >
              {periodLine}
            </Text>

            {isUpcoming && <UpcomingBanner />}

            <HeroZone>
              <BudgetDetailHero
                metrics={metrics}
                currency={currency}
                rollover={budget.rollover ?? 0}
                projectedReportMonth={projectedReportMonth}
                onPressCalculation={() =>
                  overlays.current?.showRealizedBalance()
                }
                onPressRollover={
                  budget.previousBudgetId == null
                    ? undefined
                    : // Push, not replace: reading where the carry-over came from
                      // is a step back in time the user expects to return from,
                      // unlike the pager's sideways moves.
                      () => router.push(`/budget/${budget.previousBudgetId}`)
                }
              />
            </HeroZone>

            <ContentZone style={styles.zone}>
              {/* Only after the user has actually pointed an envelope for less
                than it planned — before that it answers a question nobody
                asked. */}
              {isPessimisticTipArmed && (
                <View style={styles.gutter}>
                  <Tooltip
                    id="pessimistic-check"
                    icon="shield-check-outline"
                    title={t("budgets.detail.protectedTitle")}
                    message={t("budgets.detail.protectedMessage")}
                  />
                </View>
              )}

              {isTight && (
                <View style={styles.gutter}>
                  <TightMonthCard
                    onWithdraw={() => overlays.current?.showWithdrawal()}
                    onDismiss={() => {
                      dismissWithdrawal(id);
                      setCardDismissed(true);
                    }}
                  />
                </View>
              )}

              <DetailsFilterBar
                filters={filters}
                counts={counts}
                checkedCounts={stateCounts}
                hideChecked={isUpcoming}
                onChange={setFilters}
              />

              {filters.checked === "over" && canCatchUp && (
                <View style={styles.gutter}>
                  <Button
                    mode="outlined"
                    icon="swap-horizontal"
                    onPress={() => overlays.current?.showCatchUp()}
                  >
                    {t("budgets.catchUp.fromMonth")}
                  </Button>
                </View>
              )}

              <View style={styles.gutter}>
                <Tooltip
                  id="gestures"
                  icon="gesture-tap"
                  title={t("budgets.detail.gesturesTitle")}
                  message={t("budgets.detail.gesturesMessage")}
                />
              </View>
            </ContentZone>
          </View>
        }
      />

      <BudgetDetailOverlays
        ref={overlays}
        budgetId={id}
        period={{ year: budget.year, month: budget.month }}
        currency={currency}
        payDayOfMonth={payDayOfMonth}
        missingAmount={Math.max(0, -metrics.remaining)}
        viewModel={viewModel}
        ledger={{
          lines: details.data.budgetLines,
          transactions: details.data.transactions,
          rollover: budget.rollover ?? 0,
        }}
        separatedAccounts={details.data.separatedAccounts}
        monthName={monthName}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The rhythm is per row rather than a container `gap`, which a virtualised
  // list has no single container to hold.
  content: { flexGrow: 1, paddingBottom: FAB_CLEARANCE },
  pager: { zIndex: 1 },
  // No horizontal padding on the zone: the gutter belongs to each block, so
  // that the chip rail inside it can still run the full width of the display.
  zone: { paddingHorizontal: 0, paddingBottom: 0, gap: SPACING.md },
  gutter: { paddingHorizontal: SCREEN_PADDING },
  period: { paddingHorizontal: SCREEN_PADDING, paddingBottom: SPACING.sm },
  sectionHeader: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  empty: { paddingVertical: SPACING.lg, textAlign: "center" },
});

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import Animated, {
  LinearTransition,
  useReducedMotion,
} from "react-native-reanimated";
import {
  BudgetFormulas,
  getBudgetPeriodForDate,
  moneyDifference,
  type SupportedCurrency,
  type Transaction,
  type TransactionKind,
} from "pulpe-shared";
import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BackHandler, RefreshControl, StyleSheet, View } from "react-native";
import { Searchbar, Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { usePushOnce } from "@/core/navigation/push-once";
import { LedgerSegment } from "@/core/ui/ledger";
import { NavTitle } from "@/core/ui/nav-title";
import { SectionHeader } from "@/core/ui/section-header";
import { useHeroColors, useV2Colors } from "@/core/ui/scheme-colors";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { armTip, dismissTip, useIsTipArmed } from "@/core/tips/tips-store";
import { Tooltip } from "@/core/tips/tooltip";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import {
  capitalizeFirst,
  formatDayMonthShort,
  formatMonthName,
} from "@/core/ui/date-format";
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
  useBudgetList,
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
  overrunTotal,
  sectionTotals,
  separatedSections,
  type SeparatedSectionView,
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
  elidesMonth,
  periodNote,
  periodProgress,
  periodRange,
} from "@/features/budget-details/month-period";
import { MonthMenu } from "@/features/budget-details/components/month-menu";
import { MonthPickerSheet } from "@/features/budget-details/components/month-picker-sheet";
import {
  AddForecastRow,
  RolloverRow,
} from "@/features/budget-details/components/section-extra-rows";
import { shouldOfferWithdrawal } from "@/features/budget-details/savings-withdrawal/withdrawal-gate";
import { TransactionRow } from "@/features/budget-details/components/transaction-row";
import { buildCurrentMonthViewModel } from "@/features/current-month/current-month-view-model";
import { reportSource } from "@/features/current-month/month-recap";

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

/** The carry-over line of Revenus, already worded. */
interface RolloverView {
  title: string;
  /** Absent while the budget it comes from is not known. */
  subtitle?: string;
  amount: string;
  amountLabel: string;
  /** Absent when there is no earlier budget to open. */
  previousBudgetId: string | null;
}

/**
 * The month flattened into rows, because a budget grows without bound in two
 * directions at once — envelopes and loose operations — and mounting all of
 * both to show a screenful is what makes an old account open slowly.
 */
type DetailRow =
  | { key: string; kind: "header"; title: string; total: string }
  | { key: string; kind: "separatedHeader"; view: SeparatedSectionView }
  | ({ key: string; kind: "line"; item: LineItem } & SegmentPosition)
  | ({
      key: string;
      kind: "transaction";
      transaction: Transaction;
    } & SegmentPosition)
  | ({ key: string; kind: "rollover"; view: RolloverView } & SegmentPosition)
  | ({
      key: string;
      kind: "add";
      section: TransactionKind;
      title: string;
    } & SegmentPosition);

/** Where a row falls in its section's card: which corners it carries. */
interface SegmentPosition {
  isFirst: boolean;
  isLast: boolean;
}

function position(index: number, count: number): SegmentPosition {
  return { isFirst: index === 0, isLast: index === count - 1 };
}

interface DetailRowInput {
  sections: ReturnType<typeof detailsSections>;
  free: Transaction[];
  separated: SeparatedSectionView[];
  /** One total per nature, printed at the right of its title. */
  totals: Record<TransactionKind, string>;
  titleOf: (kind: TransactionKind) => string;
  /** The carry-over, in Revenus; null where it is not shown. */
  rollover: RolloverView | null;
  /** « Ajouter » closes each section of the month being lived. */
  addTitleOf: ((kind: TransactionKind) => string) | null;
}

/** Section order of the boards. */
const KIND_ORDER: TransactionKind[] = ["income", "saving", "expense"];

function detailRows({
  sections,
  free,
  separated,
  totals,
  titleOf,
  rollover,
  addTitleOf,
}: DetailRowInput): DetailRow[] {
  const rows: DetailRow[] = [];

  for (const kind of KIND_ORDER) {
    const items =
      sections.find((section) => section.kind === kind)?.items ?? [];
    const loose = free.filter((transaction) => transaction.kind === kind);
    const hasRollover = kind === "income" && rollover !== null;
    const count =
      items.length +
      loose.length +
      (hasRollover ? 1 : 0) +
      (addTitleOf === null ? 0 : 1);
    if (items.length + loose.length + (hasRollover ? 1 : 0) === 0) continue;

    rows.push({
      key: `header-${kind}`,
      kind: "header",
      title: titleOf(kind),
      total: totals[kind],
    });
    let index = 0;
    for (const item of items) {
      rows.push({
        key: item.line.id,
        kind: "line",
        item,
        ...position(index++, count),
      });
    }
    for (const transaction of loose) {
      rows.push({
        key: transaction.id,
        kind: "transaction",
        transaction,
        ...position(index++, count),
      });
    }
    if (hasRollover) {
      rows.push({
        key: "rollover",
        kind: "rollover",
        view: rollover,
        ...position(index++, count),
      });
    }
    if (addTitleOf !== null) {
      rows.push({
        key: `add-${kind}`,
        kind: "add",
        section: kind,
        title: addTitleOf(kind),
        ...position(index++, count),
      });
    }
  }

  // Under the budget's own rows, in the server's order, flag or not.
  for (const view of separated) {
    rows.push({
      key: `separated-${view.accountId}`,
      kind: "separatedHeader",
      view,
    });
    const lines = view.sections.flatMap((section) => section.items);
    const total = lines.length + view.free.length;
    lines.forEach((item, index) =>
      rows.push({
        key: item.line.id,
        kind: "line",
        item,
        ...position(index, total),
      }),
    );
    view.free.forEach((transaction, index) =>
      rows.push({
        key: transaction.id,
        kind: "transaction",
        transaction,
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

/** « +340 » for a carry-over: the sign only where there is a figure to sign. */
function signedAmount(value: number, currency: SupportedCurrency): string {
  const amount = formatAmount(value, currency);
  return value > 0 && /\d/.test(amount) ? `+${amount}` : amount;
}

export default function BudgetDetailScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const { id, cover, checked } = useLocalSearchParams<{
    id: string;
    cover?: string;
    /** `over` when the Home's « prévisions dépassées » opened the month. */
    checked?: string;
  }>();
  const theme = useTheme();
  const shouldReduceMotion = useReducedMotion();
  const hero = useHeroColors();
  const v2 = useV2Colors();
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
  const allBudgets = useBudgetList();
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
  // « Couvrir avec mon épargne » on the Home opens this month with the sheet
  // already up: once, and only after the month it belongs to has loaded.
  const hasOpenedCover = useRef(false);
  const isLoaded = details.data !== undefined;
  useEffect(() => {
    if (cover !== "1" || !isLoaded || hasOpenedCover.current) return;
    if (overlays.current === null) return;
    hasOpenedCover.current = true;
    overlays.current.showWithdrawal();
  }, [cover, isLoaded]);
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
  const [chosenFilters, setFilters] = useState<DetailsFilters>(
    checked === "over"
      ? { ...DEFAULT_FILTERS, checked: "over" }
      : DEFAULT_FILTERS,
  );
  const filters: DetailsFilters = useMemo(
    () => (isUpcoming ? { ...chosenFilters, checked: "all" } : chosenFilters),
    [isUpcoming, chosenFilters],
  );
  const [isSearchVisible, setSearchVisible] = useState(false);
  const [isMonthPickerOpen, setMonthPickerOpen] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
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

  // The bar is there from the first frame, whatever the data says: the screen
  // does not change under the user's thumb when it lands.
  const pendingBar = <NavTitle title="" onBack={() => router.back()} />;

  if (details.isPending || settings.isPending) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {pendingBar}
        <BudgetDetailSkeleton />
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
  const isTight = shouldOfferWithdrawal({
    available: metrics.remaining,
    viewedPeriod: { year: budget.year, month: budget.month },
    payDayOfMonth,
  });
  // Only a plan can be deleted: the month being lived in and the past are kept.
  // The live period follows the payday rule; the server enforces the same cut.
  const timing = budgetTiming(
    budget,
    getBudgetPeriodForDate(new Date(), payDayOfMonth),
  );
  const isFutureMonth = timing === "future";
  const isCurrentMonth = timing === "current";
  const months = budgetsInPeriodOrder([
    ...(budgetPeriods.data ?? []),
    ...(boundaryPeriods.data ?? []),
  ]);

  const monthName = formatMonthName(budget.month, budget.year, locale);
  const monthTitle = capitalizeFirst(monthName, locale);
  // Mid-sentence, the month keeps the casing its language gives it.
  const monthInSentence = `${monthName} ${budget.year}`;
  const { month: liveMonth, year: liveYear } = getBudgetPeriodForDate(
    new Date(),
    payDayOfMonth,
  );
  const formatPeriodDate = (date: Date) => formatDayMonthShort(date, locale);
  // The month stands alone on the bar, its period under it. The year is said
  // only of another year's month, which nothing else on the screen would date,
  // and it is the year of the last day: a December paid on the 5th ends in January.
  const periodLine =
    progress === null
      ? ""
      : `${periodRange(progress, formatPeriodDate, t)}${budget.year === liveYear ? "" : ` ${progress.end.getFullYear()}`}`;
  const note = progress === null ? null : periodNote(progress, t);
  const overrun = overrunTotal(
    details.data.budgetLines,
    details.data.transactions,
  );
  const totals = sectionTotals(metrics);

  const rollover = budget.rollover ?? 0;
  // The list comes by pages, newest first: an old month may not be in it yet.
  const source =
    reportSource(
      budget,
      months.filter((month) => month.id === budget.previousBudgetId),
    ) ?? reportSource(budget, allBudgets.data ?? []);
  const sourceMonthName =
    source === null ? null : formatMonthName(source.month, source.year, locale);
  const hasRolloverRow =
    moneyDifference(rollover, 0) !== 0 &&
    filters.search === "" &&
    filters.checked !== "over" &&
    (filters.kind === "all" || filters.kind === "income");
  const rolloverView: RolloverView | null = hasRolloverRow
    ? {
        title:
          sourceMonthName === null
            ? t("home.recap.reportUnknown")
            : t(
                elidesMonth(sourceMonthName)
                  ? "budgets.detail.rollover.titleElided"
                  : "budgets.detail.rollover.title",
                { month: sourceMonthName },
              ),
        subtitle: isUpcoming
          ? t("budgets.detail.rollover.estimated", {
              month: formatMonthName(liveMonth, budget.year, locale),
            })
          : sourceMonthName === null
            ? undefined
            : t("budgets.detail.rollover.subtitle", { month: sourceMonthName }),
        amount: signedAmount(rollover, currency),
        amountLabel: formatCurrency(rollover, currency),
        previousBudgetId: budget.previousBudgetId ?? null,
      }
    : null;
  // The carry-over keeps the list from being empty, so the word that says
  // nothing is left to point goes under it.
  const isAllPointed =
    rolloverView !== null &&
    filters.checked === "unchecked" &&
    filters.kind === "all" &&
    sections.length + free.length + separated.length === 0;
  const rows = detailRows({
    sections,
    free,
    separated,
    totals: {
      income: formatAmount(totals.income, currency),
      saving: formatAmount(totals.saving, currency),
      expense: formatAmount(totals.expense, currency),
    },
    titleOf: (kind) => t(`budgets.detail.filters.${kind}`),
    rollover: rolloverView,
    addTitleOf:
      isCurrentMonth && filters.search === ""
        ? (kind) =>
            t("budgets.detail.add.toSection", {
              section: t(`budgets.detail.filters.${kind}`),
            })
        : null,
  });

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
            placeholderTextColor={v2.ink3}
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
        <NavTitle
          title={monthTitle}
          caption={periodLine}
          onBack={() => router.back()}
        >
          <MonthMenu
            kind={filters.kind}
            onChangeKind={(kind) => setFilters({ ...filters, kind })}
            canCompare={isCurrentMonth}
            canDelete={isFutureMonth}
            onGoToMonth={() => setMonthPickerOpen(true)}
            onCompare={() => overlays.current?.showReconcile()}
            onSearch={() => setSearchVisible(true)}
            onTracking={() => overlays.current?.showRealizedBalance()}
            onDelete={() => setDeleteOpen(true)}
          />
        </NavTitle>
      )}

      <MonthPickerSheet
        isVisible={isMonthPickerOpen}
        onDismiss={() => setMonthPickerOpen(false)}
        months={months}
        currentBudgetId={id}
        // Replace rather than push: the months are one screen the user moves
        // sideways in, not a stack to back out of one by one.
        onSelect={(budgetId) => {
          setMonthPickerOpen(false);
          router.replace(`/budget/${budgetId}`);
        }}
      />
      <DeleteMonthAction
        budgetId={budget.id}
        monthTitle={monthInSentence}
        monthName={monthName}
        currency={currency}
        isOpen={isDeleteOpen}
        onClose={() => setDeleteOpen(false)}
        liveMonthName={formatMonthName(liveMonth, budget.year, locale)}
      />

      <Animated.FlatList
        // A new filter is a new list: letting the layout animation carry rows
        // from the old filter's positions left them off-screen, an empty page
        // under "Dépassées".
        key={`${filters.checked}-${filters.kind}`}
        data={rows}
        keyExtractor={(row) => row.key}
        // On the cells, where the list places them: pointing a line moves it
        // from "À pointer" to "Pointé", and that move is what animates. A
        // `layout` on a view inside a row never fired — within its own cell
        // the row does not move. `layout`, never `entering`: the row exists
        // either way, and an `entering` animation takes it out of flow while it
        // plays, which in this app once left a whole screen drawing over its
        // own chrome.
        // None with reduced motion: a row added then stayed drawn over the next
        // one, which read as a forecast lost.
        itemLayoutAnimation={
          shouldReduceMotion
            ? undefined
            : LinearTransition.springify(SPRING.duration).dampingRatio(
                SPRING.dampingRatio,
              )
        }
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
                <SectionHeader title={row.title} total={row.total} />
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
          if (row.kind === "rollover") {
            const { previousBudgetId } = row.view;
            return (
              <LedgerSegment isFirst={row.isFirst} isLast={row.isLast}>
                <RolloverRow
                  title={row.view.title}
                  subtitle={row.view.subtitle}
                  amount={row.view.amount}
                  amountLabel={row.view.amountLabel}
                  // Push, not replace: reading where the carry-over came from
                  // is a step back in time the user expects to return from,
                  // unlike the month list's sideways moves.
                  onPress={
                    previousBudgetId === null
                      ? undefined
                      : () => router.push(`/budget/${previousBudgetId}`)
                  }
                />
              </LedgerSegment>
            );
          }
          if (row.kind === "add") {
            return (
              <LedgerSegment isFirst={row.isFirst} isLast={row.isLast}>
                <AddForecastRow
                  accessibilityLabel={row.title}
                  onPress={() => overlays.current?.showForecast(row.section)}
                />
              </LedgerSegment>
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
                  // Saving is never an alert, here as on the home.
                  isUnplanned={row.transaction.kind !== "saving"}
                  onPress={() =>
                    overlays.current?.editTransaction(row.transaction)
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
                // A month still to come has no rail: every row says it opens.
                hasChevron={isUpcoming}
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
            <BudgetDetailHero
              metrics={metrics}
              currency={currency}
              overrun={overrun}
              note={note}
              isUpcoming={isUpcoming}
              onPressCalculation={() => overlays.current?.showRealizedBalance()}
              onCover={
                isTight ? () => overlays.current?.showWithdrawal() : undefined
              }
            />

            <View style={styles.zone}>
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

              {!isUpcoming && (
                <DetailsFilterBar
                  filters={filters}
                  checkedCounts={stateCounts}
                  onChange={setFilters}
                />
              )}

              {filters.checked === "over" && canCatchUp && (
                <View style={styles.gutter}>
                  <ActionButton
                    variant="secondary"
                    size="small"
                    icon="swap-horizontal"
                    onPress={() => overlays.current?.showCatchUp()}
                  >
                    {t("budgets.catchUp.fromMonth")}
                  </ActionButton>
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
            </View>
          </View>
        }
        ListFooterComponent={
          isUpcoming ? (
            <Text
              variant="bodySmall"
              style={[styles.footer, { color: hero.support }]}
            >
              {t("budgets.detail.upcomingFooter")}
            </Text>
          ) : isAllPointed ? (
            <Text
              variant="bodyMedium"
              style={[
                styles.empty,
                styles.gutter,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("budgets.detail.allChecked")}
            </Text>
          ) : null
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
  // No horizontal padding on the zone: the gutter belongs to each block, so
  // that the chip rail inside it can still run the full width of the display.
  zone: { gap: SPACING.md, paddingTop: SPACING.md },
  footer: { paddingHorizontal: SCREEN_PADDING, paddingVertical: SPACING.md },
  gutter: { paddingHorizontal: SCREEN_PADDING },
  sectionHeader: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  empty: { paddingVertical: SPACING.lg, textAlign: "center" },
});

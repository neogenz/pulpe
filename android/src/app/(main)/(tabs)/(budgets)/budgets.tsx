import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  BudgetFormulas,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  type BudgetSparse,
  type SupportedCurrency,
} from "pulpe-shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import { ActivityIndicator, FAB, Text, useTheme } from "react-native-paper";

import { usePushOnce } from "@/core/navigation/push-once";
import {
  invalidateUserSettings,
  useUserSettings,
} from "@/core/user-settings/user-settings-queries";
import { useFabOnScroll } from "@/core/ui/fab-on-scroll";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import {
  capitalizeFirst,
  formatDayMonthShort,
  formatMonthName,
  formatMonthShort,
} from "@/core/ui/date-format";
import { HandRing } from "@/core/ui/hand-marks";
import { LedgerCard } from "@/core/ui/ledger";
import { PlaceholderScreen } from "@/core/ui/placeholder-screen";
import { Notice } from "@/core/ui/notice";
import { useRipple } from "@/core/ui/ripple";
import { SectionHeader } from "@/core/ui/section-header";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import {
  useFinancialColors,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import { TabHeader } from "@/core/ui/tab-header";
import {
  BRAND_TYPE,
  FAB_CLEARANCE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SCREEN_PADDING,
  SPACING,
} from "@/core/ui/theme";
import type { translate } from "@/core/i18n/i18n";
import { useTranslation } from "@/core/i18n/locale-store";
import { usePullToRefresh } from "@/core/ui/pull-to-refresh";
import {
  type BudgetTiming,
  type Period,
  type YearCell,
  budgetsOfYear,
  budgetTiming,
  budgetYears,
  initialBudgetYear,
  yearCells,
} from "@/features/budgets/budget-list-selectors";
import { availableMonths } from "@/features/budgets/available-months";
import {
  invalidateBudgetData,
  refetchStaleBudgetList,
  useBudgetList,
} from "@/features/budgets/budget-queries";
import { budgetUsagePercentage } from "@/features/budget-details/budget-details-selectors";
import { useNow } from "@/features/current-month/current-month-queries";

const MONTHS_PER_ROW = 4;
const MS_PER_DAY = 86_400_000;
const USAGE_BAR_HEIGHT = 4;
/** The grid's cell: the board's 60dp tall block with its 10dp padding. */
const CELL_MIN_HEIGHT = 60;

/**
 * The year as twelve cells, then the months being lived in and the ones ahead
 * — `Budgets` on the boards. The grid is how a closed month is reached and how
 * a missing one is seen; below it only the month in progress and the months to
 * come keep a row, and the next free month offers itself in a card.
 */
export default function BudgetsScreen() {
  // Repaints this screen when amounts are hidden or shown; the masking
  // itself lives in the formatters.
  useAmountMasking();
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const fab = useFabOnScroll();
  const push = usePushOnce();
  const navigationResult = useLocalSearchParams<{
    createdCount?: string;
    skippedCount?: string;
    deletedMonth?: string;
  }>();
  const settings = useUserSettings();
  const budgets = useBudgetList();
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  // Read again on every return to the foreground: a period frozen at mount
  // kept "en cours" on last month after the pay day.
  const [now, readClock] = useNow();
  const pull = usePullToRefresh(() => {
    readClock();
    return invalidateBudgetData();
  });

  // A write inside a month only marks this list stale
  // (`invalidateAfterBudgetWrite`);
  // coming to the tab is when its totals are looked at, so it asks once here.
  useFocusEffect(
    useCallback(() => {
      void refetchStaleBudgetList();
    }, []),
  );

  // A year is read whole, so every page is wanted: a year cut at a page
  // boundary would close on the wrong month. A page holds three years. Keyed on
  // the paging state alone: the query result is a new object on every render.
  // A failed page stops the reading: with it, every failure re-armed the next
  // attempt, and offline the screen asked again in a loop for as long as it
  // stayed open. The failure is the screen's to show, retry included.
  const {
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = budgets;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const currentPeriod = useMemo<Period | null>(
    () =>
      settings.data?.payDayOfMonth === undefined
        ? null
        : getBudgetPeriodForDate(now, settings.data.payDayOfMonth),
    [settings.data, now],
  );
  const years = useMemo(() => budgetYears(budgets.data ?? []), [budgets.data]);

  const createdCount = navigationCount(navigationResult.createdCount);
  const skippedCount = navigationCount(navigationResult.skippedCount);
  const showsGenerationResult = createdCount !== null && skippedCount !== null;
  const showsMonthDeleted = navigationResult.deletedMonth === "1";

  const header = <TabHeader title={t("budgets.list.title")} />;

  if (budgets.isPending || settings.isPending) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {header}
        <View style={styles.loading}>
          <ActivityIndicator accessibilityLabel={t("common.loading")} />
        </View>
      </View>
    );
  }

  if (
    (budgets.isError && budgets.data === undefined) ||
    isFetchNextPageError ||
    settings.data === undefined ||
    settings.data.currency === undefined ||
    settings.data.payDayOfMonth === undefined ||
    currentPeriod === null
  ) {
    return (
      <View
        style={[styles.screen, { backgroundColor: theme.colors.background }]}
      >
        {header}
        <PlaceholderScreen
          icon="cloud-off-outline"
          title={t("budgets.list.loadErrorTitle")}
          hint={t("budgets.list.loadErrorHint")}
          action={{
            label: t("common.retry"),
            onPress: () =>
              void Promise.all([
                invalidateUserSettings(),
                invalidateBudgetData(),
              ]),
          }}
        />
      </View>
    );
  }

  const { currency, payDayOfMonth } = settings.data;
  // The chosen year only while it still has budgets: one deleted elsewhere
  // would otherwise leave the picker pointing at nothing.
  const year =
    chosenYear !== null && years.includes(chosenYear)
      ? chosenYear
      : initialBudgetYear(years, currentPeriod);
  const yearBudgets = budgetsOfYear(budgets.data ?? [], year);
  const cells = yearCells(yearBudgets, year, currentPeriod);
  const timingOf = (budget: BudgetSparse): BudgetTiming =>
    budgetTiming(budget, currentPeriod);
  const currentRows = yearBudgets.filter(
    (budget) => timingOf(budget) === "current",
  );
  const upcomingRows = yearBudgets.filter(
    (budget) => timingOf(budget) === "future",
  );
  // The next month without a budget, whichever year it falls in: the card
  // offers it from the year being lived in and the ones after it.
  const nextFree =
    year < currentPeriod.year
      ? undefined
      : availableMonths(budgets.data ?? [], now, 1, payDayOfMonth)[0];
  const rowsCard = (rows: BudgetSparse[]) => (
    <LedgerCard dividerInset={SPACING.md}>
      {rows.map((budget) => (
        <BudgetRow
          key={budget.id}
          budget={budget}
          currency={currency}
          payDayOfMonth={payDayOfMonth}
          isCurrent={timingOf(budget) === "current"}
          now={now}
          locale={locale}
          t={t}
        />
      ))}
    </LedgerCard>
  );

  return (
    // The app bar carries the status bar inset; asking the safe area for the
    // top edge too would double it.
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      {header}
      {years.length === 0 ? (
        <PlaceholderScreen
          icon="calendar-blank-outline"
          title={t("budgets.list.emptyTitle")}
          hint={t("budgets.list.emptyHint")}
          action={{
            label: t("budgets.list.create"),
            onPress: () => router.push("/budget/create"),
          }}
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          {...fab.scrollProps}
          refreshControl={<RefreshControl {...pull} />}
        >
          {years.length > 1 && (
            <SegmentedPicker
              value={String(year)}
              onValueChange={(value) => setChosenYear(Number(value))}
              accessibilityLabel={t("budgets.list.yearSelector")}
              buttons={years.map((value) => ({
                value: String(value),
                label: String(value),
              }))}
            />
          )}

          <View style={styles.grid}>
            {Array.from({ length: cells.length / MONTHS_PER_ROW }, (_, row) => (
              <View key={row} style={styles.gridRow}>
                {cells
                  .slice(row * MONTHS_PER_ROW, (row + 1) * MONTHS_PER_ROW)
                  .map((cell) => (
                    <MonthCell
                      key={cell.month}
                      cell={cell}
                      year={year}
                      currency={currency}
                      locale={locale}
                      t={t}
                      onOpen={() =>
                        cell.budget !== null
                          ? push(`/budget/${cell.budget.id}`)
                          : push({
                              pathname: "/budget/create",
                              params: { month: cell.month, year },
                            })
                      }
                    />
                  ))}
              </View>
            ))}
          </View>
          <Text
            style={[
              LEGEND_LABEL,
              styles.caption,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("budgets.list.yearCaption")}
          </Text>

          {currentRows.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title={t("budgets.list.current")} />
              {rowsCard(currentRows)}
            </View>
          )}
          {(upcomingRows.length > 0 || nextFree !== undefined) && (
            <View style={styles.section}>
              <SectionHeader title={t("budgets.list.upcoming")} />
              {upcomingRows.length > 0 && rowsCard(upcomingRows)}
              {nextFree !== undefined && (
                <NextFreeCard
                  label={`${formatMonthName(nextFree.month, nextFree.year, locale)} ${nextFree.year}`}
                  t={t}
                  onCreate={() =>
                    router.push({
                      pathname: "/budget/create",
                      params: { month: nextFree.month, year: nextFree.year },
                    })
                  }
                  onPlan={() => router.push("/budget/plan")}
                />
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* Writing a budget happens once a month at most, so the FAB keeps to
          its plus sign: the empty state already names the action, where a
          newcomer actually is. */}
      <FAB
        testID="budgets-create"
        visible={fab.isFabVisible}
        icon="plus"
        color={theme.colors.onPrimary}
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
        onPress={() => router.push("/budget/create")}
        accessibilityLabel={t("budgets.list.createAccessibility")}
      />

      <Notice
        clearsFab
        visible={showsGenerationResult}
        onDismiss={() =>
          router.setParams({
            createdCount: undefined,
            skippedCount: undefined,
          })
        }
      >
        {showsGenerationResult
          ? t("budgets.plan.result", {
              created: t("budgets.plan.resultCreated", {
                count: createdCount,
              }),
              skipped: t("budgets.plan.resultSkipped", {
                count: skippedCount,
              }),
            })
          : ""}
      </Notice>

      <Notice
        clearsFab
        visible={showsMonthDeleted}
        onDismiss={() => router.setParams({ deletedMonth: undefined })}
      >
        {t("budgets.list.monthDeleted")}
      </Notice>
    </View>
  );
}

function navigationCount(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * One month of the grid: its name, and what the budget leaves at the end of it.
 * A closed month sinks into the paper, the month in progress and the ones
 * ahead stand on a white card, the month in progress circled by hand; a month
 * with no budget is a dashed outline, and opens the creation form when it can
 * still be created.
 */
function MonthCell({
  cell,
  year,
  currency,
  locale,
  t,
  onOpen,
}: {
  cell: YearCell;
  year: number;
  currency: SupportedCurrency;
  locale: string;
  t: typeof translate;
  onOpen: () => void;
}) {
  const theme = useTheme();
  const hero = useHeroColors();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const ripple = useRipple();
  const month = formatMonthShort(cell.month, year, locale);
  const remaining = cell.budget?.remaining ?? 0;
  const amount = formatAmount(remaining, currency);
  const isEmpty = cell.state === "none";
  const isCurrent = cell.state === "current";
  const ink = isEmpty ? v2.ink3 : isCurrent ? hero.ink : hero.support;
  const surface =
    cell.state === "closed"
      ? v2.sunk
      : isEmpty
        ? "transparent"
        : theme.colors.surface;
  const label = isEmpty
    ? t(
        cell.canCreate ? "budgets.list.cell.create" : "budgets.list.cell.none",
        {
          month,
        },
      )
    : t(`budgets.list.cell.${cell.state}`, { month, amount });

  const body = (
    <>
      <Text
        importantForAccessibility="no"
        style={[
          LEGEND_LABEL,
          {
            color: isCurrent ? v2.accentInk : ink,
            fontWeight: isCurrent ? "700" : "600",
          },
        ]}
      >
        {month}
      </Text>
      <Text
        importantForAccessibility="no"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={[
          BRAND_TYPE.gridFigure,
          {
            color:
              remaining < 0 && !isEmpty
                ? financial.overBudget
                : isCurrent
                  ? hero.ink
                  : ink,
          },
        ]}
      >
        {isEmpty ? "–" : amount}
      </Text>
      {isCurrent && <HandRing />}
    </>
  );
  const cellStyle: StyleProp<ViewStyle> = [
    styles.cell,
    { backgroundColor: surface },
    isEmpty && {
      borderColor: v2.line2,
      borderWidth: 1.5,
      borderStyle: "dashed",
    },
  ];

  if (isEmpty && !cell.canCreate) {
    return (
      <View accessible accessibilityLabel={label} style={cellStyle}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={
        cell.budget === null
          ? `budget-cell-new-${cell.month}`
          : `budget-cell-${cell.budget.id}`
      }
      onPress={onOpen}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={cellStyle}
    >
      {body}
    </Pressable>
  );
}

/** « Prochain mois libre »: the way forward, in a card under the months ahead. */
function NextFreeCard({
  label,
  t,
  onCreate,
  onPlan,
}: {
  label: string;
  t: typeof translate;
  onCreate: () => void;
  onPlan: () => void;
}) {
  const theme = useTheme();

  return (
    <View style={[styles.free, { backgroundColor: theme.colors.surface }]}>
      <Text variant="titleMedium" style={{ color: theme.colors.onSurface }}>
        {t("budgets.list.nextFree", { month: label })}
      </Text>
      <ActionButton
        testID="budgets-create-missing"
        variant="secondary"
        size="small"
        onPress={onCreate}
      >
        {t("budgets.list.createNamed", { month: label })}
      </ActionButton>
      <ActionButton testID="budgets-plan" variant="text" onPress={onPlan}>
        {t("budgets.list.planMany")}
      </ActionButton>
    </View>
  );
}

/**
 * A month in progress or ahead: its name, the dates it spans, what it leaves
 * and, for the month being lived, the share of the money already committed.
 */
function BudgetRow({
  budget,
  currency,
  payDayOfMonth,
  isCurrent,
  now,
  locale,
  t,
}: {
  budget: BudgetSparse;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  isCurrent: boolean;
  now: Date;
  locale: string;
  t: typeof translate;
}) {
  const theme = useTheme();
  const hero = useHeroColors();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const ripple = useRipple();
  const push = usePushOnce();
  const month = budget.month ?? 1;
  const year = budget.year ?? new Date().getFullYear();
  const remaining = budget.remaining ?? 0;
  const state = BudgetFormulas.emotionState(budget);
  const name = capitalizeFirst(formatMonthName(month, year, locale), locale);
  const usagePercentage = budgetUsagePercentage({
    totalExpenses: budget.totalExpenses ?? 0,
    available: (budget.totalIncome ?? 0) + (budget.rollover ?? 0),
  });

  return (
    <Pressable
      testID={`budget-row-${budget.id}`}
      onPress={() => push(`/budget/${budget.id}`)}
      android_ripple={ripple}
      accessibilityRole="button"
      style={styles.row}
    >
      <View style={styles.rowLine}>
        <View style={styles.rowText}>
          <Text variant="titleMedium" style={{ color: hero.ink }}>
            {name}
          </Text>
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {periodLabel(t, locale, month, year, payDayOfMonth, isCurrent, now)}
          </Text>
          {isCurrent && (
            <View style={styles.usage}>
              <View style={[styles.usageTrack, { backgroundColor: v2.sunk }]}>
                <View
                  style={[
                    styles.usageFill,
                    {
                      backgroundColor:
                        state === "deficit" ? financial.overBudget : hero.ink,
                      width: `${Math.min(Math.max(usagePercentage, 0), 100)}%`,
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  LEGEND_LABEL,
                  styles.usageLabel,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("budgets.list.usage", {
                  percent: Math.round(Math.max(usagePercentage, 0)),
                })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.amount}>
          <Text
            numberOfLines={1}
            style={[
              BRAND_TYPE.rowAmount,
              { color: remaining < 0 ? financial.overBudget : hero.ink },
            ]}
          >
            {formatAmount(remaining, currency)}
          </Text>
          {budget.remaining != null && (
            <Text
              style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
            >
              {t(
                isCurrent
                  ? "budgets.list.available"
                  : "budgets.list.availablePlanned",
              )}
            </Text>
          )}
        </View>
        <MaterialCommunityIcons
          name="chevron-right"
          size={ICON_SIZE.lg}
          color={v2.ink3}
          importantForAccessibility="no"
          style={styles.chevron}
        />
      </View>
    </Pressable>
  );
}

/** « 25 oct. au 24 nov. », and for the month being lived « · jour 10 sur 31 ». */
function periodLabel(
  t: typeof translate,
  locale: string,
  month: number,
  year: number,
  payDayOfMonth: number | null,
  isCurrent: boolean,
  now: Date,
): string {
  const { startDate, endDate } = getBudgetPeriodDates(
    month,
    year,
    payDayOfMonth,
  );
  const dates = {
    start: formatDayMonthShort(startDate, locale),
    end: formatDayMonthShort(endDate, locale),
  };
  if (!isCurrent) return t("budgets.list.period", dates);
  const day = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return t("budgets.list.periodDay", {
    ...dates,
    day: Math.round((day(now) - day(startDate)) / MS_PER_DAY) + 1,
    total: Math.round((day(endDate) - day(startDate)) / MS_PER_DAY) + 1,
  });
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.sm,
    paddingBottom: FAB_CLEARANCE,
    gap: SPACING.lg,
  },
  section: { gap: SPACING.sm },
  grid: { gap: SPACING.sm },
  gridRow: { flexDirection: "row", gap: SPACING.sm },
  cell: {
    flex: 1,
    minHeight: CELL_MIN_HEIGHT,
    justifyContent: "space-between",
    gap: SPACING.xs + SPACING.xxs,
    paddingHorizontal: SPACING.sm + SPACING.xxs,
    paddingTop: SPACING.sm + SPACING.xxs,
    paddingBottom: SPACING.sm + 1,
    borderRadius: RADIUS.tile,
  },
  // Sits closer to the grid than the sections do, as the board draws it.
  caption: { marginTop: -SPACING.md, paddingHorizontal: SPACING.xs },
  free: {
    gap: SPACING.sm + SPACING.xxs,
    padding: SPACING.md,
    borderRadius: RADIUS.card,
  },
  row: {
    justifyContent: "center",
    minHeight: 64,
    paddingVertical: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  rowLine: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  rowText: { flex: 1, gap: SPACING.xxs },
  usage: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  usageTrack: {
    flex: 1,
    height: USAGE_BAR_HEIGHT,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  usageFill: { height: "100%", borderRadius: RADIUS.full },
  usageLabel: { fontWeight: "600" },
  amount: { alignItems: "flex-end", gap: SPACING.xxs },
  // Pulled into the row's padding: the mark ends where the amounts above it end.
  chevron: { marginRight: -SPACING.xs, marginLeft: -SPACING.sm },
  fab: { position: "absolute", right: SPACING.md, bottom: SPACING.md },
});

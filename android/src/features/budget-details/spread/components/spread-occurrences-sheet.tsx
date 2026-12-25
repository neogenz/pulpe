import {
  type BudgetPeriod,
  getBudgetPeriodForDate,
  type SpreadOccurrenceItem,
  spreadOccurrenceItems,
  spreadTracker,
  type SupportedCurrency,
} from "pulpe-shared";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  ActivityIndicator,
  ProgressBar,
  Text,
  useTheme,
} from "react-native-paper";

import { Amount } from "@/core/ui/amount";
import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { HandTick } from "@/core/ui/hand-marks";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { FormCard } from "@/core/ui/sheet-parts";
import { ICON_SIZE, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

import { useSpreadOccurrences } from "../spread-queries";

const PERCENT = 100;

interface SpreadOccurrencesSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  spreadGroupId: string;
  /** The month the sheet was opened from — the one marked in the list. */
  viewedPeriod: BudgetPeriod;
  payDayOfMonth: number | null;
  currency: SupportedCurrency;
}

/**
 * The whole spread, month by month. It answers the question a single tranche
 * cannot: how much of this expense is already behind, and what the months still
 * open have left to carry.
 */
export function SpreadOccurrencesSheet({
  isVisible,
  onDismiss,
  spreadGroupId,
  viewedPeriod,
  payDayOfMonth,
  currency,
}: SpreadOccurrencesSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const occurrences = useSpreadOccurrences(isVisible ? spreadGroupId : null);

  // Past is judged against the month actually being lived in, pay-day aware —
  // reading a spread from an older budget must not turn its own months future.
  const livePeriod = useMemo(
    () => getBudgetPeriodForDate(new Date(), payDayOfMonth),
    [payDayOfMonth],
  );
  const items = useMemo(
    () =>
      spreadOccurrenceItems(occurrences.data ?? [], viewedPeriod, livePeriod),
    [occurrences.data, viewedPeriod, livePeriod],
  );
  const tracker = useMemo(() => spreadTracker(items), [items]);
  const hero = useHeroColors();
  const isLivePeriodViewed =
    livePeriod.month === viewedPeriod.month &&
    livePeriod.year === viewedPeriod.year;

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("budgets.actions.spread.occurrencesTitle")}
    >
      {occurrences.isPending && (
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      )}

      {occurrences.isError && (
        <Text variant="bodyMedium" style={{ color: theme.colors.error }}>
          {t("budgets.actions.spread.occurrencesError")}
        </Text>
      )}

      {tracker !== null && (
        <View style={styles.tracker}>
          <View style={styles.trackerRow}>
            <Text variant="titleSmall">
              {t("budgets.actions.spread.progress", {
                current: tracker.currentIndex,
                count: tracker.count,
              })}
            </Text>
            <Amount size="meta" tone="muted">
              {formatCurrency(tracker.cumulatedAmount, currency)} /{" "}
              {formatCurrency(tracker.totalAmount, currency)}
            </Amount>
          </View>

          <ProgressBar
            progress={tracker.progressPercent / PERCENT}
            color={hero.ink}
            style={styles.progress}
          />

          <Text
            variant="labelMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {tracker.remainingToProvision <= 0
              ? t("budgets.actions.spread.complete")
              : tracker.perRemainingMonth === null
                ? t("budgets.actions.spread.missing", {
                    amount: formatCurrency(
                      tracker.remainingToProvision,
                      currency,
                    ),
                  })
                : t("budgets.actions.spread.remaining", {
                    amount: formatCurrency(
                      tracker.remainingToProvision,
                      currency,
                    ),
                    monthly: formatCurrency(
                      tracker.perRemainingMonth,
                      currency,
                    ),
                  })}
          </Text>
        </View>
      )}

      {items.length > 0 && (
        <FormCard>
          {items.map((item) => (
            <OccurrenceRow
              key={item.occurrence.budgetLineId}
              item={item}
              currency={currency}
              isLivePeriodViewed={isLivePeriodViewed}
            />
          ))}
        </FormCard>
      )}
    </FormModal>
  );
}

function OccurrenceRow({
  item,
  currency,
  isLivePeriodViewed,
}: {
  item: SpreadOccurrenceItem;
  currency: SupportedCurrency;
  isLivePeriodViewed: boolean;
}) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const { occurrence } = item;
  const hasReal = occurrence.transactionCount > 0;

  return (
    <View style={styles.row}>
      {/* The month keeps its ink: the tick says it is paid, never a strike. The row stays readable piece by piece (month, amount), so only the mark says « checked ». */}
      <View
        style={styles.mark}
        accessible={item.isChecked}
        accessibilityLabel={
          item.isChecked ? t("budgets.detail.filters.checked") : undefined
        }
      >
        {item.isChecked && <HandTick />}
      </View>
      <View style={styles.rowBody}>
        <View style={styles.rowLabels}>
          <Text
            variant="bodyLarge"
            style={[
              styles.month,
              // A past month recedes through its ink, never through the row's
              // opacity: 0.5 over the whole row took its amounts to 2.42:1, the
              // failure `budget-line-row.tsx` already names. The instalments a
              // spread has already paid are exactly what someone opens this sheet
              // to count.
              item.isPast && { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {formatMonthName(occurrence.month, occurrence.year, locale)}
          </Text>
          {item.isViewed && (
            <Text variant="labelMedium" style={{ color: theme.colors.primary }}>
              {t(
                `budgets.actions.spread.${isLivePeriodViewed ? "currentMonth" : "here"}`,
              )}
            </Text>
          )}
        </View>

        {/* A month with real operations shows what it cost against what it
            planned; the plan alone would read as still open. */}
        {hasReal ? (
          <View style={styles.rowAmounts}>
            <Amount size="row">
              {formatCurrency(occurrence.consumed, currency)}
            </Amount>
            <Amount size="meta" tone="muted">
              / {formatCurrency(occurrence.amount, currency)}
            </Amount>
          </View>
        ) : (
          <Amount size="row">
            {formatCurrency(occurrence.amount, currency)}
          </Amount>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tracker: { gap: SPACING.xs },
  trackerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: SPACING.sm,
  },
  progress: { height: SPACING.sm, borderRadius: RADIUS.full },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: TOUCH_TARGET,
  },
  rowBody: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: SPACING.md,
  },
  rowLabels: { gap: SPACING.xxs },
  rowAmounts: {
    // As wide as its content, a rounding gap would be enough to wrap it.
    flexGrow: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "flex-end",
    columnGap: SPACING.xs,
  },
  month: { textTransform: "capitalize" },
  mark: { width: ICON_SIZE.lg, height: ICON_SIZE.lg },
});

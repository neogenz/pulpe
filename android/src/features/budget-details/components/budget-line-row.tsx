import type { SupportedCurrency } from "pulpe-shared";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Icon, Text, useTheme } from "react-native-paper";

import { KIND_ICONS, recurrenceLabel } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { IconDisc } from "@/core/ui/icon-disc";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  ICON_SIZE,
  RADIUS,
  ROW,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import type { LineItem } from "../budget-details-selectors";
import type { LinkedCounterpart } from "../linked-counterpart";

import { PointCircle } from "./point-circle";
import { SwipeToPoint } from "./swipe-to-point";

interface BudgetLineRowProps {
  item: LineItem;
  currency: SupportedCurrency;
  isSyncing: boolean;
  tagSummary: string | null;
  counterpart?: LinkedCounterpart | null;
  onPress: () => void;
  onToggle: () => void;
  /** The disclosure mark of a row that opens a page, drawn on a month still to come. */
  hasChevron?: boolean;
}

/**
 * One envelope: what it plans, what it has absorbed, and whether it has been
 * pointed — `BudgetLineMixedRow` on iOS. The disc says the nature and is the
 * pointing control; the metadata line says how it recurs and what it is tied
 * to.
 */
export function BudgetLineRow({
  item,
  currency,
  isSyncing,
  tagSummary,
  counterpart = null,
  onPress,
  onToggle,
  hasChevron = false,
}: BudgetLineRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const ripple = useRipple();
  const financial = useFinancialColors();
  const stacksAmount = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const muted = theme.colors.onSurfaceVariant;
  // The disc wears the nature, whatever the amount beside it says: an income
  // is blue, a saving green, an expense amber — burnt once it has overrun.
  const discColor =
    item.line.kind === "income"
      ? financial.income
      : item.line.kind === "saving"
        ? financial.savings
        : item.isOverBudget
          ? financial.overBudget
          : financial.expense;
  const { line, consumed } = item;
  // Consumption speaks first (« Reste 188.50 »); an untouched line names where
  // it comes from instead.
  const fact =
    line.savingsGoalId != null
      ? t("budgets.detail.goalShort")
      : line.spreadGroupId != null
        ? t("budgets.detail.spread")
        : line.kind === "income" && line.savingsWithdrawalGroupId != null
          ? t("budgets.detail.withdrawal")
          : line.sourceSavingsGoalName != null
            ? t("budgets.detail.withdrawnFrom", {
                name: line.sourceSavingsGoalName,
              })
            : recurrenceLabel(t, line.recurrence);
  const subtitle =
    consumed === null
      ? [fact, tagSummary]
      : [
          t(`budgets.detail.row.${consumed.kind}`, {
            amount: formatAmount(Math.abs(consumed.amount), currency),
          }),
          tagSummary,
        ];
  const metadata = subtitle
    .filter((part): part is string => part !== null)
    .join(" · ");
  // A goal already names the other side of the movement.
  const counterpartText =
    counterpart !== null &&
    line.savingsGoalId == null &&
    line.sourceSavingsGoalName == null
      ? `${t(counterpart.labelKey)} · ${counterpart.name}`
      : null;
  // Printed without its currency, which the hero says once. An expense keeps its
  // plan, its subtitle says what went past it; an income or a saving has no such
  // subtitle, so its row carries the amount the section's total counts.
  const amountShown = line.kind === "expense" ? line.amount : item.shownAmount;
  const formattedAmount = `${line.kind === "income" ? "+" : ""}${formatAmount(amountShown, currency)}`;
  // How much of the plan the movements have used; full, and ochre, past it.
  const usedShare =
    consumed === null || line.amount <= 0
      ? null
      : item.isOverBudget
        ? 1
        : Math.min(item.consumption.allocated / line.amount, 1);

  const isPointable = line.sourceSavingsGoalId == null;
  const amount = (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
      style={[
        BRAND_TYPE.rowAmount,
        TABULAR_DIGITS,
        { color: theme.colors.onSurface },
        !stacksAmount && styles.amount,
        !stacksAmount && isPointable && styles.pointableAmount,
      ]}
    >
      {formattedAmount}
    </Text>
  );

  return (
    <SwipeToPoint
      isChecked={item.isChecked}
      tint={discColor}
      isEnabled={isPointable}
      onPoint={onToggle}
    >
      {(guard) => (
        <View style={[styles.row, isPointable && styles.discInset]}>
          {isPointable && (
            <PointCircle
              isChecked={item.isChecked}
              isSyncing={isSyncing}
              label={line.name}
              onToggle={guard(onToggle) ?? onToggle}
            />
          )}
          <Pressable
            onPress={guard(onPress)}
            android_ripple={ripple}
            style={[styles.open, !isPointable && styles.discInset]}
            accessibilityRole="button"
            // The nature in words and the amount unsigned, as iOS speaks the
            // row: a `+` before masked digits would still be read out.
            accessibilityLabel={[
              t(`vocabulary.kind.${line.kind}`),
              line.name,
              metadata,
              counterpartText,
              formatCurrency(amountShown, currency),
            ]
              .filter((part) => part !== null)
              .join(" · ")}
            accessibilityHint={t("budgets.detail.openForecast")}
          >
            {/* Planned withdrawals are pointed from their goal. */}
            {!isPointable && (
              <View style={styles.plainDisc}>
                <IconDisc name={KIND_ICONS[line.kind]} tint={discColor} />
              </View>
            )}
            <View style={styles.labels}>
              <Text
                variant="titleMedium"
                numberOfLines={stacksAmount ? undefined : 2}
                style={{ color: theme.colors.onSurface }}
              >
                {line.name}
              </Text>
              {usedShare !== null && (
                <View
                  testID="budget-row-meter"
                  style={[styles.meter, { backgroundColor: v2.sunk }]}
                >
                  <View
                    style={{
                      width: `${usedShare * 100}%`,
                      height: METER_HEIGHT,
                      backgroundColor: item.isOverBudget
                        ? financial.overBudget
                        : muted,
                    }}
                  />
                </View>
              )}
              <Text
                variant="bodySmall"
                numberOfLines={stacksAmount ? undefined : 1}
                style={[
                  { color: muted },
                  item.isOverBudget && {
                    color: financial.overBudget,
                    fontWeight: "700",
                  },
                ]}
              >
                {metadata}
              </Text>
              {counterpartText !== null && (
                <View style={styles.counterpart}>
                  <View
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                  >
                    <Icon
                      source="wallet-outline"
                      size={ICON_SIZE.sm}
                      color={muted}
                    />
                  </View>
                  <Text
                    variant="bodySmall"
                    numberOfLines={1}
                    style={[styles.counterpartText, { color: muted }]}
                  >
                    {counterpartText}
                  </Text>
                </View>
              )}
              {stacksAmount && amount}
            </View>
            {!stacksAmount && amount}
            {hasChevron && (
              <MaterialCommunityIcons
                name="chevron-right"
                size={ICON_SIZE.lg}
                color={v2.ink3}
                testID="budget-row-chevron"
                importantForAccessibility="no"
              />
            )}
          </Pressable>
        </View>
      )}
    </SwipeToPoint>
  );
}

/**
 * Centres the point circle on the 36dp disc column a `LedgerRow` keeps, so the
 * text and the dividers stay on its rail: (48 − 36) / 2, whatever the circle's size.
 */
const TARGET_INSET = (TOUCH_TARGET - ROW.disc) / 2;
const DISC_GAP = SPACING.sm + SPACING.xs - TARGET_INSET;

const METER_HEIGHT = 4;

const styles = StyleSheet.create({
  meter: {
    height: METER_HEIGHT,
    borderRadius: RADIUS.full,
    overflow: "hidden",
    marginVertical: SPACING.xxs,
  },
  row: { flexDirection: "row", alignItems: "center" },
  counterpart: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
  },
  counterpartText: { flexShrink: 1 },
  discInset: { paddingLeft: SPACING.md - TARGET_INSET },
  open: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: DISC_GAP,
    minHeight: ROW.minHeight,
    paddingLeft: DISC_GAP,
    paddingRight: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  plainDisc: {
    width: TOUCH_TARGET,
    alignItems: "center",
  },
  labels: { flex: 1, gap: SPACING.xxs, paddingVertical: SPACING.sm },
  // The row's gap is shaved for the disc's touch target; the amount takes the
  // shave back, or a long name ellipsized 6dp from it and the two read as one.
  amount: {
    maxWidth: "45%",
    marginLeft: TARGET_INSET,
  },
  // Keep room for the amount on narrow rows now that the point target is outside the button.
  pointableAmount: { maxWidth: "55%" },
});

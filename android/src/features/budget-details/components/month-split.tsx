import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import {
  useFinancialColors,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import { splitTagged } from "@/core/ui/tagged-text";
import { BRAND_TYPE, LEGEND_LABEL, RADIUS, SPACING } from "@/core/ui/theme";

const BAR_HEIGHT = 10;
/** The paper left between the ink and what remains. */
const JOINT_WIDTH = 2;

interface MonthSplitProps {
  expenses: number;
  savings: number;
  available: number;
  currency: SupportedCurrency;
  /** Names the expenses part where the screen says something else, as a model does. */
  expensesLabel?: string;
  /** What the overrun envelopes went past: the tip of the ink turns ochre. */
  overrun?: number;
}

interface MonthGauge {
  /** The share of the track drawn in ink, 0 to 1, the ochre tip included. */
  inkShare: number;
  /** The last part of the ink that went past what was planned, 0 to `inkShare`. */
  overrunShare: number;
  /** A month that is short: the whole track is ochre. */
  isShort: boolean;
  /** The income already committed, rounded; null when there is no income to share. */
  engagedPercent: number | null;
}

/**
 * What the gauge draws, from the same totals as the hero. The income is what is
 * spent, saved and left: a negative `available` is the month's shortfall, and
 * the ink is then the share of the income in what the month committed.
 */
export function monthGauge(
  expenses: number,
  savings: number,
  available: number,
  overrun = 0,
): MonthGauge {
  const committed = expenses + savings;
  const income = committed + available;
  const engagedPercent =
    income > 0 ? Math.round((committed / income) * 100) : null;

  if (available < 0) {
    return {
      inkShare: committed > 0 ? Math.max(income, 0) / committed : 0,
      // The whole track is already ochre: a tip would not show.
      overrunShare: 0,
      isShort: true,
      engagedPercent,
    };
  }
  const inkShare = income > 0 ? Math.max(committed, 0) / income : 0;
  return {
    inkShare,
    overrunShare:
      income > 0 ? Math.min(Math.max(overrun, 0) / income, inkShare) : 0,
    isShort: false,
    engagedPercent,
  };
}

/**
 * Where a month's money goes, in two tones: ink for what is already committed,
 * green for what remains, a joint of paper between them, and one legend line —
 * `AvailableSplit.swift`. A part at zero is not cited; the line wraps under the
 * percentage when it does not fit (large text, long German words).
 */
export function MonthSplit({
  expenses,
  savings,
  available,
  currency,
  expensesLabel,
  overrun = 0,
}: MonthSplitProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const hero = useHeroColors();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  const gauge = monthGauge(expenses, savings, available, overrun);
  const income = expenses + savings + available;
  const amount = (value: number) => formatAmount(value, currency);
  const label = { color: theme.colors.onSurfaceVariant };
  const figure = [BRAND_TYPE.legendFigure, { color: hero.ink }];
  // The paper the gauge lies on: the month no longer sits in a white card.
  const joint = {
    width: JOINT_WIDTH,
    backgroundColor: hero.surfaceTop,
  };

  return (
    <View style={styles.split}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          gauge.isShort
            ? t("budgets.detail.hero.split.summaryShort", {
                income: amount(Math.max(income, 0)),
                expenses: amount(expenses),
                savings: amount(savings),
                missing: amount(-available),
              })
            : t("budgets.detail.hero.split.summary", {
                income: amount(income),
                expenses: amount(expenses),
                savings: amount(savings),
                available: amount(available),
              })
        }
        style={[
          styles.track,
          {
            backgroundColor: gauge.isShort
              ? financial.overBudget
              : v2.gaugeRemaining,
          },
        ]}
      >
        {gauge.inkShare > 0 && (
          <>
            <View
              style={{
                width: `${(gauge.inkShare - gauge.overrunShare) * 100}%`,
                backgroundColor: hero.ink,
              }}
            />
            <View style={joint} />
            {gauge.overrunShare > 0 && (
              <>
                <View
                  testID="gauge-overrun"
                  style={{
                    width: `${gauge.overrunShare * 100}%`,
                    backgroundColor: financial.overBudget,
                  }}
                />
                <View style={joint} />
              </>
            )}
          </>
        )}
      </View>

      <View style={styles.legend}>
        {gauge.engagedPercent !== null && (
          <Text style={[LEGEND_LABEL, label]}>
            {splitTagged(
              t("budgets.detail.hero.split.engaged", {
                percent: gauge.engagedPercent,
              }),
            ).map(({ tag, text }) =>
              tag === null ? (
                text
              ) : (
                <Text key={text} style={figure}>
                  {text}
                </Text>
              ),
            )}
          </Text>
        )}
        <View style={styles.figures}>
          {expenses > 0 && (
            <Text style={[LEGEND_LABEL, label]}>
              {expensesLabel ?? t("budgets.detail.hero.split.expenses")}{" "}
              <Text style={figure}>{amount(expenses)}</Text>
            </Text>
          )}
          {expenses > 0 && savings > 0 && (
            <Text
              importantForAccessibility="no"
              accessibilityElementsHidden
              style={[LEGEND_LABEL, label]}
            >
              ·
            </Text>
          )}
          {savings > 0 && (
            <Text style={[LEGEND_LABEL, label]}>
              {t("budgets.detail.hero.split.savings")}{" "}
              <Text style={figure}>{amount(savings)}</Text>
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  split: { gap: SPACING.sm },
  track: {
    flexDirection: "row",
    height: BAR_HEIGHT,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: SPACING.md,
    rowGap: SPACING.xs,
  },
  figures: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: SPACING.xs,
  },
});

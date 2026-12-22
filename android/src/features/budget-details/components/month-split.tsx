import type { SupportedCurrency } from "pulpe-shared";
import { Fragment, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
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
  /** What the month spent beyond its plan: the tip of the ink turns ochre. */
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
  const parts = [
    {
      name: expensesLabel ?? t("budgets.detail.hero.split.expenses"),
      value: expenses,
    },
    { name: t("budgets.detail.hero.split.savings"), value: savings },
  ].filter(({ value }) => value > 0);
  // Too long for one line, each part takes its own and the dot between them goes.
  const signature = `${parts.map(({ name, value }) => `${name} ${amount(value)}`).join()} ${useWindowDimensions().fontScale}`;
  const [stacked, setStacked] = useState<string | null>(null);
  const isStacked = stacked === signature;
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
        {parts.length > 0 && (
          <Text
            // Fresh for each month: the figures decide whether they fit on one line.
            key={signature}
            onTextLayout={({ nativeEvent }) => {
              if (nativeEvent.lines.length > 1) setStacked(signature);
            }}
            style={[LEGEND_LABEL, styles.figures, label]}
          >
            {parts.map(({ name, value }, index) => (
              <Fragment key={name}>
                {index > 0 && (isStacked ? "\n" : " · ")}
                {name} <Text style={figure}>{amount(value)}</Text>
              </Fragment>
            ))}
          </Text>
        )}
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
  figures: { maxWidth: "100%" },
});

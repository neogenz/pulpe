import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type BudgetPeriodDates, type SupportedCurrency } from "pulpe-shared";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { ActionButton } from "@/core/ui/action-button";
import { formatCurrency } from "@/core/ui/amount-format";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { formatDayMonth } from "@/core/ui/date-format";
import { hapticCommit, hapticSelection } from "@/core/ui/haptics";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useRipple } from "@/core/ui/ripple";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { HighlightedSentence } from "@/core/ui/text-highlight";
import {
  BRAND_TYPE,
  ICON_SIZE,
  SCREEN_PADDING,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";
import { useTranslation } from "@/core/i18n/locale-store";

import { scrubEyebrow, scrubFigure, scrubReading } from "../balance-scrub";
import type { TrendedTrajectory } from "../current-month-view-model";
import {
  chartAccessibilityLabel,
  rhythmSentence,
  showsVerdict,
  verdictSentence,
  type HeroPresentation,
} from "../home-hero-presentation";
import { BalanceTrajectoryChart } from "./balance-trajectory-chart";

interface HomeHeroCardProps {
  /**
   * Passed in rather than derived here: the drift row reads the same verdict to
   * decide whether an envelope overrun was covered elsewhere, and two cards
   * computing it apart is how they end up contradicting each other.
   */
  presentation: HeroPresentation;
  trajectory: TrendedTrajectory | null;
  /** What the chart's captions date: the period the trajectory spans. */
  period: BudgetPeriodDates;
  currency: SupportedCurrency;
  /** Forecasts past their plan: « À faire » says it, the sentence stays quiet. */
  overrunCount: number;
  /**
   * The first month of an account with nothing recorded: the sentence is the
   * plain « pile sur ton plan », with no rhythm to project.
   */
  startsFresh?: boolean;
  onPressCalculation: () => void;
  /** Offered when the month is short and savings can cover it. */
  onCover?: () => void;
}

/**
 * What the month is heading for, flat on the paper: the figure alone and
 * centred, what it is, one sentence naming the state, the way to its
 * calculation, then the month's course from one edge of the screen to the
 * other. A month that is short turns the figure ochre, drops the sentence and
 * offers to be covered. `HomeHeroCard.swift` is its twin.
 */
export function HomeHeroCard({
  presentation,
  trajectory,
  period,
  currency,
  overrunCount,
  startsFresh = false,
  onPressCalculation,
  onCover,
}: HomeHeroCardProps) {
  const hero = useHeroColors();
  const theme = useTheme();
  const accent = useAccentColor(presentation);
  const { locale, t } = useTranslation();
  const ripple = useRipple();
  const areHidden = useAmountVisibility((state) => state.areAmountsHidden);
  const [scrubDay, setScrubDay] = useState<number | null>(null);
  // Gesture events can land twice before a render, so the last day is read
  // from a ref rather than from this render's closure.
  const lastScrubDay = useRef<number | null>(null);
  const reading =
    scrubDay === null || trajectory === null
      ? null
      : scrubReading(scrubDay, trajectory, period.startDate);
  const figure =
    reading === null ? presentation.estimatedBalance : scrubFigure(reading);
  const isShort = presentation.estimatedBalance < 0;
  // While scrubbing the caption hands itself to the finger: the day, the stroke
  // it reads, and the plan's reading unless amounts are hidden.
  const caption =
    reading === null
      ? t(isShort ? "home.hero.captionShort" : "home.hero.caption", {
          date: formatDayMonth(period.endDate, locale),
        })
      : scrubEyebrow(t, locale, reading, currency, areHidden);
  // One tick per day crossed and one on release: a drag fires many times per
  // day column, and a touch that never became a scrub ends on null twice.
  const scrub = (day: number | null) => {
    if (day !== lastScrubDay.current) hapticSelection();
    lastScrubDay.current = day;
    setScrubDay(day);
  };
  const isVerdictShown = showsVerdict(presentation, overrunCount);
  const sentence = startsFresh
    ? t("home.hero.verdict.onPlan")
    : verdictSentence(t, locale, presentation);
  // Where the month lands if it keeps its pace, when it has one.
  const tail =
    startsFresh || trajectory === null
      ? null
      : rhythmSentence(t, locale, {
          trajectory,
          periodEnd: period.endDate,
          currency,
          amountsHidden: areHidden,
        });

  return (
    <View>
      <View style={styles.top}>
        <HeroAmount
          value={figure}
          currency={currency}
          size="home"
          // Masked, the mask alone like every other amount: no symbol read out.
          accessibilityLabel={formatCurrency(figure, currency)}
        />
        <Text
          variant="bodyLarge"
          // A scrub caption that wrapped would push the plot down under the
          // finger: alone in its row, it shrinks to stay on one line.
          numberOfLines={reading === null ? undefined : 1}
          adjustsFontSizeToFit={reading !== null}
          minimumFontScale={0.6}
          style={[TABULAR_DIGITS, styles.caption, { color: hero.support }]}
        >
          {caption}
        </Text>

        {isShort && onCover !== undefined && (
          // Kept in place while a finger reads the chart: taking it out would
          // slide the plot up under that finger. It just stops answering.
          <View
            pointerEvents={reading === null ? "auto" : "none"}
            importantForAccessibility={
              reading === null ? "auto" : "no-hide-descendants"
            }
          >
            <ActionButton
              variant="secondary"
              onPress={onCover}
              contentStyle={styles.coverContent}
              labelStyle={styles.coverLabel}
              testID="home-cover-with-savings"
            >
              {t("budgets.actions.withdrawal.cover")}
            </ActionButton>
          </View>
        )}

        {isVerdictShown && (
          <View style={styles.verdict}>
            <HighlightedSentence
              style={{
                ...BRAND_TYPE.verdict,
                textAlign: "center",
                color: startsFresh ? hero.ink : accent,
              }}
            >
              {sentence}
            </HighlightedSentence>
            {tail !== null && (
              <Text
                variant="bodyMedium"
                style={[styles.tail, { color: hero.support }]}
              >
                {tail}
              </Text>
            )}
          </View>
        )}

        <Pressable
          onPress={() => {
            hapticCommit();
            onPressCalculation();
          }}
          android_ripple={ripple}
          accessibilityRole="link"
          accessibilityHint={t("home.hero.calculationHint")}
          testID="home-calculation-link"
          style={styles.link}
        >
          <Text
            variant="labelLarge"
            style={{ color: theme.colors.primary, fontWeight: "600" }}
          >
            {t("home.hero.calculation")}
          </Text>
          <MaterialCommunityIcons
            name="chevron-right"
            size={ICON_SIZE.md}
            color={theme.colors.primary}
          />
        </Pressable>
      </View>

      {trajectory !== null && (
        <BalanceTrajectoryChart
          trajectory={trajectory}
          period={period}
          reading={reading}
          isShort={isShort}
          accessibilityLabel={chartAccessibilityLabel(t, {
            trajectory,
            currency,
            amountsHidden: areHidden,
          })}
          onScrub={scrub}
        />
      )}
    </View>
  );
}

/**
 * One accent for the verdict sentence and the projection. A month sitting
 * exactly on its plan takes the neutral ink: green is how this hero says
 * "better than planned", so spending it on "as planned" would leave nothing to
 * tell the two apart.
 */
function useAccentColor(presentation: HeroPresentation): string {
  const hero = useHeroColors();

  if (presentation.verdict === "onPlan") return hero.ink;
  switch (presentation.tone) {
    case "favorable":
      return hero.positive;
    case "caution":
      return hero.caution;
    case "deficit":
      return hero.deficit;
  }
}

const styles = StyleSheet.create({
  top: {
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.md,
  },
  caption: { textAlign: "center" },
  coverContent: { minHeight: TOUCH_TARGET },
  coverLabel: { fontSize: 15, lineHeight: 20 },
  verdict: { alignItems: "center", gap: SPACING.xs, marginTop: SPACING.xs },
  tail: { textAlign: "center" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingHorizontal: SPACING.sm,
  },
});

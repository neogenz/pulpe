import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency } from "pulpe-shared";
import { BudgetFormulas, CURRENCY_METADATA } from "pulpe-shared";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { HandNote } from "@/core/ui/hand-marks";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useHeroColors } from "@/core/ui/scheme-colors";
import {
  ICON_SIZE,
  RADIUS,
  SCREEN_PADDING,
  SPACING,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { MonthSplit } from "./month-split";

type Metrics = ReturnType<typeof BudgetFormulas.calculateAllMetrics>;

interface BudgetDetailHeroProps {
  metrics: Metrics;
  currency: SupportedCurrency;
  /** What the overrun envelopes went past: the tip of the gauge. */
  overrun: number;
  /** « pour 21 jours », « dans 22 jours »; absent on a month that is over. */
  note: string | null;
  /** A month that has not started: its figure is a projection. */
  isUpcoming: boolean;
  /** Opens « Le calcul ». */
  onPressCalculation: () => void;
  /** Offered on a month that is short and can still be covered by savings. */
  onCover?: () => void;
}

/**
 * The month's state, flat on the paper: the figure alone, highlighted while the
 * month holds, a note in the margin for the time it has left, what the figure
 * is and the way to its calculation, then where the money goes in one gauge.
 * A month that is short loses the highlight and the note, turns ochre, and
 * offers to be covered by the savings.
 */
export function BudgetDetailHero({
  metrics,
  currency,
  overrun,
  note,
  isUpcoming,
  onPressCalculation,
  onCover,
}: BudgetDetailHeroProps) {
  const hero = useHeroColors();
  const theme = useTheme();
  const { t } = useTranslation();
  const isShort = metrics.remaining < 0;
  const caption = t(
    isShort
      ? "budgets.detail.hero.short"
      : isUpcoming
        ? "budgets.detail.hero.availableProjected"
        : "budgets.detail.hero.available",
  );

  return (
    <View style={styles.hero}>
      {note !== null && !isShort && (
        <View style={styles.note}>
          <HandNote hasArrow>{note}</HandNote>
        </View>
      )}

      <HeroAmount
        value={metrics.remaining}
        currency={currency}
        isHighlighted={!isShort}
        accessibilityLabel={`${caption} ${formatAmount(metrics.remaining, currency)} ${CURRENCY_METADATA[currency].symbol}`}
      />

      <View style={styles.caption}>
        <Text variant="bodyLarge" style={{ color: hero.support }}>
          {caption}
        </Text>
        <Pressable
          onPress={onPressCalculation}
          android_ripple={{ color: hero.tile }}
          style={styles.link}
          accessibilityRole="link"
          accessibilityHint={t("budgets.detail.hero.calculationHint")}
          testID="budget-calculation-link"
        >
          <Text
            variant="labelLarge"
            style={{ color: theme.colors.primary, fontWeight: "600" }}
          >
            {t("budgets.detail.hero.calculation")}
          </Text>
          <MaterialCommunityIcons
            name="chevron-right"
            size={ICON_SIZE.md}
            color={theme.colors.primary}
          />
        </Pressable>
      </View>

      {/* Savings are counted inside `totalExpenses`: the expense part is what
          is left of it. */}
      <MonthSplit
        expenses={metrics.totalExpenses - metrics.totalSavings}
        savings={metrics.totalSavings}
        available={metrics.remaining}
        overrun={overrun}
        currency={currency}
      />

      {isShort && onCover !== undefined && (
        <ActionButton
          variant="secondary"
          onPress={onCover}
          style={styles.cover}
          contentStyle={styles.coverContent}
          labelStyle={styles.coverLabel}
          testID="budget-cover-with-savings"
        >
          {t("budgets.actions.withdrawal.cover")}
        </ActionButton>
      )}
    </View>
  );
}

/** The hero's shape before its numbers. */
export function BudgetDetailSkeleton() {
  const hero = useHeroColors();
  const { t } = useTranslation();
  const tone = { backgroundColor: hero.tile };

  return (
    <View
      style={styles.hero}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
    >
      <View style={[styles.bone, styles.boneFigure, tone]} />
      <View style={[styles.bone, styles.boneCaption, tone]} />
      <View style={[styles.bone, styles.boneBar, tone]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Room above the figure for the note, which leans out of the hero.
  hero: {
    gap: SPACING.sm,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.xl + SPACING.md,
  },
  note: { position: "absolute", top: SPACING.sm, right: SCREEN_PADDING + 18 },
  // At large text sizes the link drops under the caption instead of running off the edge.
  caption: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginTop: -SPACING.xs,
  },
  // A link owes the finger the same floor every other control keeps.
  link: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingLeft: SPACING.sm,
  },
  cover: { marginTop: SPACING.xs },
  // The board's small button, held to Material's 48dp target.
  coverContent: { minHeight: TOUCH_TARGET },
  coverLabel: { fontSize: 15, lineHeight: 20 },
  bone: { borderRadius: RADIUS.sm },
  boneFigure: { width: 200, height: 48 },
  boneCaption: { width: 140, height: 14 },
  boneBar: { alignSelf: "stretch", height: 10, marginTop: SPACING.sm },
});

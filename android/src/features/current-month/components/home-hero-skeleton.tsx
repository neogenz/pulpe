import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { RADIUS, SCREEN_PADDING, SPACING, TOUCH_TARGET } from "@/core/ui/theme";
import { useTranslation } from "@/core/i18n/locale-store";

import { lastHeroHeight, lastHeroShape } from "../home-hero-shape";

const CAPTION_WIDTH = 200;
const AMOUNT_WIDTH = 240;
const VERDICT_WIDTH = 260;
const BAR_HEIGHT = {
  caption: 16,
  amount: 78,
  tail: 32,
  cover: TOUCH_TARGET,
  chart: 150,
} as const;

/**
 * The hero's shape before its numbers, on the paper it will land on: quiet
 * tiles where the figure, its caption, what the hero said last and the curve
 * will be. No shimmer — the details arrive within a second, and a page that paints
 * its layout once is calmer than one that animates a wait.
 */
export function HomeHeroSkeleton() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [shape] = useState(lastHeroShape);
  const [height] = useState(lastHeroHeight);
  const hasVerdict = shape === "pace" || shape === "sentence";
  const tone = { backgroundColor: theme.colors.surfaceVariant };

  return (
    <View
      testID="home-hero-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
      style={styles.hero}
    >
      <View testID="home-hero-skeleton-top" style={[styles.top, { height }]}>
        <View style={[styles.bar, styles.amount, tone]} />
        <View style={[styles.bar, styles.caption, tone]} />
        {shape === "cover" && <View style={[styles.bar, styles.cover, tone]} />}
        {hasVerdict && <View style={[styles.bar, styles.verdict, tone]} />}
        {shape === "pace" && <View style={[styles.bar, styles.tail, tone]} />}
      </View>
      <View style={[styles.bar, styles.chart, tone]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: SCREEN_PADDING },
  top: {
    alignItems: "center",
    gap: SPACING.sm,
    paddingTop: SPACING.md,
    // The room of the « Le calcul » link.
    paddingBottom: SPACING.sm + TOUCH_TARGET,
  },
  bar: { borderRadius: RADIUS.sm },
  // Margins centre each bar in the line of the text it stands for.
  caption: {
    width: CAPTION_WIDTH,
    height: BAR_HEIGHT.caption,
    marginVertical: SPACING.xs,
  },
  amount: {
    width: AMOUNT_WIDTH,
    height: BAR_HEIGHT.amount,
    marginVertical: SPACING.sm,
  },
  // Fills what the hero took, on as many lines as its sentence had.
  verdict: { width: VERDICT_WIDTH, flex: 1 },
  cover: {
    width: VERDICT_WIDTH,
    height: BAR_HEIGHT.cover,
    borderRadius: RADIUS.full,
  },
  // The two lines of « À ce rythme, il te restera… », shown most of the month.
  tail: { width: VERDICT_WIDTH, height: BAR_HEIGHT.tail },
  chart: { height: BAR_HEIGHT.chart },
});

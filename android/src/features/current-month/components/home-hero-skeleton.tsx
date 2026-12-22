import { StyleSheet, View } from "react-native";

import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { RADIUS, SCREEN_PADDING, SPACING, TOUCH_TARGET } from "@/core/ui/theme";
import { useTranslation } from "@/core/i18n/locale-store";

const CAPTION_WIDTH = 200;
const AMOUNT_WIDTH = 240;
const VERDICT_WIDTH = 260;
const BAR_HEIGHT = {
  caption: 16,
  amount: 78,
  verdict: 20,
  tail: 32,
  chart: 150,
} as const;

/**
 * The hero's shape before its numbers, on the paper it will land on: quiet
 * tiles where the figure, its caption, its verdict, the pace and the curve will
 * be. No shimmer — the details arrive within a second, and a page that paints
 * its layout once is calmer than one that animates a wait.
 */
export function HomeHeroSkeleton() {
  const hero = useHeroColors();
  const { t } = useTranslation();
  // The pace sentence is all figures: hidden amounts leave it out.
  const hasTail = !useAmountVisibility((state) => state.areAmountsHidden);
  const tone = { backgroundColor: hero.tile };

  return (
    <View
      testID="home-hero-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
      style={styles.hero}
    >
      <View style={[styles.bar, styles.amount, tone]} />
      <View style={[styles.bar, styles.caption, tone]} />
      <View style={[styles.bar, styles.verdict, tone]} />
      {hasTail && <View style={[styles.bar, styles.tail, tone]} />}
      <View style={[styles.bar, styles.chart, tone]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: SPACING.sm,
    paddingTop: SPACING.md,
    paddingHorizontal: SCREEN_PADDING,
  },
  bar: { borderRadius: RADIUS.sm },
  // Margins make up the rest of each text's line, so the curve stays put when
  // the numbers land. A verdict on two lines still pushes it down by one line.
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
  verdict: {
    width: VERDICT_WIDTH,
    height: BAR_HEIGHT.verdict,
    marginVertical: SPACING.xs,
  },
  // The two lines of « À ce rythme, il te restera… », shown most of the month.
  tail: {
    width: VERDICT_WIDTH,
    height: BAR_HEIGHT.tail,
    marginBottom: SPACING.xs,
  },
  // Under the room of the « Le calcul » link.
  chart: {
    alignSelf: "stretch",
    height: BAR_HEIGHT.chart,
    marginTop: TOUCH_TARGET + SPACING.xs,
  },
});

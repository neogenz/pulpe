import { StyleSheet, View } from "react-native";

import { useHeroColors } from "@/core/ui/scheme-colors";
import { RADIUS, SCREEN_PADDING, SPACING } from "@/core/ui/theme";
import { useTranslation } from "@/core/i18n/locale-store";

const CAPTION_WIDTH = 200;
const AMOUNT_WIDTH = 240;
const BAR_HEIGHT = { caption: 16, amount: 78, chart: 150 } as const;

/**
 * The hero's shape before its numbers, on the paper it will land on: quiet
 * tiles where the figure, its caption and the curve will be.
 * No shimmer — the details arrive within a second, and a page that paints its
 * layout once is calmer than one that animates a wait.
 */
export function HomeHeroSkeleton() {
  const hero = useHeroColors();
  const { t } = useTranslation();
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
      <View style={[styles.bar, styles.chart, tone]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: SPACING.md,
    paddingTop: SPACING.lg,
    paddingHorizontal: SCREEN_PADDING,
  },
  bar: { borderRadius: RADIUS.sm },
  caption: { width: CAPTION_WIDTH, height: BAR_HEIGHT.caption },
  amount: { width: AMOUNT_WIDTH, height: BAR_HEIGHT.amount },
  chart: { alignSelf: "stretch", height: BAR_HEIGHT.chart },
});

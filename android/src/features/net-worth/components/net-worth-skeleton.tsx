import { ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ContentZone, HeroZone } from "@/core/ui/hero";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { RADIUS, SPACING } from "@/core/ui/theme";

const HERO_WIDTH = { eyebrow: 110, amount: 190, sideLabel: 84, sideValue: 100 };
const ROW_WIDTH = {
  section: 110,
  title: 130,
  subtitle: 88,
  amount: 76,
};
const BAR_HEIGHT = {
  eyebrow: 14,
  amount: 44,
  caption: 12,
  body: 16,
  section: 14,
} as const;

/**
 * Loading state for « Mon patrimoine »: quiet static tiles inside `HeroZone`
 * and `ContentZone` matching the hero figure and account group cards, without
 * shimmer (same convention as `HomeHeroSkeleton`).
 */
export function NetWorthSkeleton() {
  const theme = useTheme();
  const hero = useHeroColors();
  const { t } = useTranslation();
  const heroTile = { backgroundColor: hero.tile };
  const surfaceTile = { backgroundColor: theme.colors.surfaceVariant };
  const cardSurface = { backgroundColor: theme.colors.surface };

  return (
    <ScrollView
      testID="net-worth-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
      contentContainerStyle={styles.scroll}
    >
      <HeroZone style={styles.hero}>
        <View style={[styles.bar, styles.eyebrow, heroTile]} />
        <View style={[styles.bar, styles.amount, heroTile]} />
        <View style={styles.sides}>
          <View style={styles.side}>
            <View style={[styles.bar, styles.sideLabel, heroTile]} />
            <View style={[styles.bar, styles.sideValue, heroTile]} />
          </View>
          <View style={styles.side}>
            <View style={[styles.bar, styles.sideLabel, heroTile]} />
            <View style={[styles.bar, styles.sideValue, heroTile]} />
          </View>
        </View>
      </HeroZone>

      <ContentZone style={styles.content}>
        <View style={[styles.bar, styles.sectionTitle, surfaceTile]} />
        {[0, 1].map((card) => (
          <View key={card} style={[styles.card, cardSurface]}>
            {[0, 1, 2].map((row) => (
              <View key={row} style={styles.row}>
                <View style={styles.rowText}>
                  <View style={[styles.bar, styles.rowTitle, surfaceTile]} />
                  <View style={[styles.bar, styles.rowSubtitle, surfaceTile]} />
                </View>
                <View style={[styles.bar, styles.rowAmount, surfaceTile]} />
              </View>
            ))}
          </View>
        ))}
      </ContentZone>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  hero: { gap: SPACING.md },
  sides: { flexDirection: "row", gap: SPACING.xl },
  side: { gap: SPACING.xs },
  content: { gap: SPACING.md, paddingBottom: SPACING.xl },
  card: {
    borderRadius: RADIUS.card,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: SPACING.xs,
  },
  rowText: { gap: SPACING.xs },
  bar: { borderRadius: RADIUS.sm },
  eyebrow: { width: HERO_WIDTH.eyebrow, height: BAR_HEIGHT.eyebrow },
  amount: { width: HERO_WIDTH.amount, height: BAR_HEIGHT.amount },
  sideLabel: { width: HERO_WIDTH.sideLabel, height: BAR_HEIGHT.caption },
  sideValue: { width: HERO_WIDTH.sideValue, height: BAR_HEIGHT.body },
  sectionTitle: { width: ROW_WIDTH.section, height: BAR_HEIGHT.section },
  rowTitle: { width: ROW_WIDTH.title, height: BAR_HEIGHT.body },
  rowSubtitle: { width: ROW_WIDTH.subtitle, height: BAR_HEIGHT.caption },
  rowAmount: { width: ROW_WIDTH.amount, height: BAR_HEIGHT.body },
});

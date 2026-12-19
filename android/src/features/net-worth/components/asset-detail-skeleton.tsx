import { ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { useHeroColors } from "@/core/ui/scheme-colors";
import { RADIUS, SCREEN_PADDING, SPACING } from "@/core/ui/theme";

const HERO_WIDTH = { eyebrow: 96, amount: 184, caption: 170 };
const ROW_WIDTH = { section: 96, title: 148, subtitle: 88, amount: 72 };
const BAR_HEIGHT = {
  eyebrow: 14,
  amount: 44,
  caption: 12,
  body: 16,
  section: 14,
} as const;

/**
 * Loading state for an element's detail (`asset/[id].tsx`): mirrors the
 * balance summary and the history card with static tiles (no
 * shimmer), while pagination below keeps its own `<ActivityIndicator />`.
 */
export function AssetDetailSkeleton() {
  const theme = useTheme();
  const hero = useHeroColors();
  const { t } = useTranslation();
  const heroTile = { backgroundColor: hero.tile };
  const surfaceTile = { backgroundColor: theme.colors.surfaceVariant };
  const cardSurface = { backgroundColor: theme.colors.surface };

  return (
    <ScrollView
      testID="asset-detail-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
      contentContainerStyle={styles.scroll}
    >
      <View style={styles.hero}>
        <View style={[styles.bar, styles.eyebrow, heroTile]} />
        <View style={[styles.bar, styles.amount, heroTile]} />
        <View style={[styles.bar, styles.caption, heroTile]} />
      </View>

      <View style={styles.content}>
        <View style={[styles.bar, styles.sectionTitle, surfaceTile]} />
        <View style={[styles.card, cardSurface]}>
          {[0, 1, 2, 3].map((row) => (
            <View key={row} style={styles.row}>
              <View style={styles.rowText}>
                <View style={[styles.bar, styles.rowTitle, surfaceTile]} />
                <View style={[styles.bar, styles.rowSubtitle, surfaceTile]} />
              </View>
              <View style={[styles.bar, styles.rowAmount, surfaceTile]} />
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 },
  hero: { paddingHorizontal: SCREEN_PADDING, gap: SPACING.sm },
  content: {
    gap: SPACING.md,
    padding: SCREEN_PADDING,
    paddingBottom: SPACING.xxl,
  },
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
  caption: { width: HERO_WIDTH.caption, height: BAR_HEIGHT.caption },
  sectionTitle: { width: ROW_WIDTH.section, height: BAR_HEIGHT.section },
  rowTitle: { width: ROW_WIDTH.title, height: BAR_HEIGHT.body },
  rowSubtitle: { width: ROW_WIDTH.subtitle, height: BAR_HEIGHT.caption },
  rowAmount: { width: ROW_WIDTH.amount, height: BAR_HEIGHT.body },
});

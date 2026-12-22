import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import type { SavingsGoal, SavingsGoalProgress } from "pulpe-shared";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import {
  useCardSurface,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  ICON_SIZE,
  LEGEND_LABEL,
  RADIUS,
  SPACING,
} from "@/core/ui/theme";

import { goalTileCaption } from "../goal-presentation";
import { confirmedFraction } from "../goals-vm";

const TILE_HEIGHT = 168;
/** The crest of the fill: the board's 172 x 7 wave, stretched to the tile. */
const WAVE_PATH = "M0 7V3.5C29 0 57 0 86 3.5S143 7 172 3.5V7Z";
const WAVE = { width: 172, height: 7 } as const;
/** The wave dips this far into the fill so no seam shows between them. */
const WAVE_OVERLAP = 1;

/** Holds the line of an amount not read yet, so nothing moves when it lands. */
export const BLANK_LINE = " ";

interface GoalTileProps {
  goal: SavingsGoal;
  progress: SavingsGoalProgress | undefined;
  currency: Parameters<typeof formatAmount>[1];
  onPress: () => void;
}

/**
 * An active goal as a tile that fills from the bottom as it nears its target —
 * the `Objectifs` board's jar. The fill is its progress, never an alert: a
 * goal with its deadline behind it fills the same way.
 */
export function GoalTile({ goal, progress, currency, onPress }: GoalTileProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const hero = useHeroColors();
  const ripple = useRipple();
  const { locale, t } = useTranslation();
  const fraction = Math.min(
    Math.max((progress && confirmedFraction(progress)) ?? 0, 0),
    1,
  );
  const caption = goalTileCaption(goal, progress, { t, locale, currency });
  const saved =
    progress === undefined ? null : formatAmount(progress.confirmed, currency);
  const target =
    goal.targetAmount === null
      ? null
      : formatAmount(goal.targetAmount, currency);

  return (
    <Pressable
      testID={`goal-row-${goal.id}`}
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={[
        goal.name,
        caption.text,
        saved === null || target === null
          ? saved
          : `${saved} ${t("goals.list.ofTarget", { amount: target })}`,
      ]
        .filter((part) => part !== null)
        .join(", ")}
      style={[styles.tile, cardSurface]}
    >
      <TileFill fraction={fraction} />
      <Text variant="titleSmall" style={[styles.name, { color: hero.ink }]}>
        {goal.name}
      </Text>
      {caption.text !== null &&
        (caption.isAction ? (
          <View style={styles.action}>
            <Text
              style={[
                LEGEND_LABEL,
                styles.actionText,
                { color: theme.colors.primary },
              ]}
            >
              {caption.text}
            </Text>
            <MaterialCommunityIcons
              name="chevron-right"
              size={ICON_SIZE.sm}
              color={theme.colors.primary}
              importantForAccessibility="no"
            />
          </View>
        ) : (
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {caption.text}
          </Text>
        ))}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[BRAND_TYPE.tileFigure, styles.figure, { color: hero.ink }]}
      >
        {saved ?? BLANK_LINE}
      </Text>
      {target !== null && (
        <Text style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}>
          {t("goals.list.ofTarget", { amount: target })}
        </Text>
      )}
    </Pressable>
  );
}

/** The tile that opens the form for a new goal: an outline, a plus, a name. */
export function NewGoalTile({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { t } = useTranslation();

  return (
    <Pressable
      testID="goal-tile-new"
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="button"
      style={[styles.tile, styles.newTile, { borderColor: v2.line2 }]}
    >
      <View style={[styles.plus, { backgroundColor: v2.accentWash }]}>
        <MaterialCommunityIcons
          name="plus"
          size={ICON_SIZE.md}
          color={v2.accentInk}
          importantForAccessibility="no"
        />
      </View>
      <Text variant="titleSmall" style={{ color: theme.colors.primary }}>
        {t("goals.list.newGoal")}
      </Text>
    </Pressable>
  );
}

/** What the tile holds so far: a wash from the bottom, topped by a soft crest. */
function TileFill({ fraction }: { fraction: number }) {
  const v2 = useV2Colors();
  const [width, setWidth] = useState(0);
  const wave = useMemo(() => Skia.Path.MakeFromSVGString(WAVE_PATH), []);
  const level = `${fraction * 100}%` as const;

  if (fraction === 0) return null;
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={StyleSheet.absoluteFill}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <View
        testID="goal-tile-fill"
        style={[styles.fill, { height: level, backgroundColor: v2.accentWash }]}
      />
      {wave !== null && width > 0 && (
        <Canvas style={[styles.wave, { bottom: level, width }]}>
          <Group transform={[{ scaleX: width / WAVE.width }]}>
            <Path path={wave} color={v2.accentWash} />
          </Group>
        </Canvas>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minHeight: TILE_HEIGHT,
    gap: SPACING.xs - 1,
    padding: SPACING.md - SPACING.xxs,
    borderRadius: RADIUS.card,
    overflow: "hidden",
  },
  name: { fontSize: 15, lineHeight: 19, fontWeight: "600" },
  action: { flexDirection: "row", alignItems: "center" },
  actionText: { fontWeight: "600" },
  // The figure takes the room the name and caption leave, so it sits low.
  figure: { marginTop: "auto" },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0 },
  wave: {
    position: "absolute",
    left: 0,
    height: WAVE.height,
    marginBottom: -WAVE_OVERLAP,
  },
  newTile: {
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm + SPACING.xxs,
    borderWidth: 1.5,
  },
  plus: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

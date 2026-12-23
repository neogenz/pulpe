import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, useTheme } from "react-native-paper";

import { ActionButton } from "./action-button";
import { useV2Colors } from "./scheme-colors";
import { BRAND_TYPE, RADIUS, SCREEN_PADDING, SPACING } from "./theme";

const DISC_SIZE = 96;
const GLYPH_SIZE = 44;

interface PlaceholderScreenProps {
  /**
   * What the screen is showing nothing about, or what went wrong. This screen
   * serves both, and without it the two were indistinguishable — the same title
   * over the same hint over the same button, so a network failure read exactly
   * like "you have not made a budget yet" and the user could not tell whether
   * to act or to retry.
   */
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  /** Empty states guide rather than apologise — the Tutoiement Rule. */
  hint?: string;
  /** A way out of the state, when there is one to offer. */
  action?: {
    label: string;
    icon?: ComponentProps<typeof MaterialCommunityIcons>["name"];
    loading?: boolean;
    onPress: () => void;
  };
  /**
   * `accent` guides (an empty state), `neutral` reports (a failure, a pause).
   * The disc carries it — `StatusScreen` on iOS.
   */
  tone?: "accent" | "neutral";
  /** The other way out, when retrying may never get past the state. */
  secondaryAction?: { label: string; onPress: () => void };
}

/**
 * A screen that is only a state, as the boards draw `Maj-requise`,
 * `Maintenance` and `Erreur-reseau`: a disc, a title, a few lines, and the way
 * out pinned to the bottom, the other one in text under it.
 */
export function PlaceholderScreen({
  icon,
  title,
  hint,
  action,
  secondaryAction,
  tone = "accent",
}: PlaceholderScreenProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const isAccent = tone === "accent";

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <ScrollView contentContainerStyle={styles.middle}>
        <View style={styles.above} />
        <View
          style={[
            styles.disc,
            { backgroundColor: isAccent ? v2.accentWash : v2.sunk },
          ]}
        >
          <MaterialCommunityIcons
            name={icon}
            size={GLYPH_SIZE}
            color={isAccent ? v2.accentInk : theme.colors.onSurfaceVariant}
            importantForAccessibility="no"
          />
        </View>
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.statusTitle,
            styles.centered,
            { color: theme.colors.onBackground },
          ]}
        >
          {title}
        </Text>
        {hint !== undefined && (
          <Text
            style={[
              styles.hint,
              styles.centered,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {hint}
          </Text>
        )}
        <View style={styles.below} />
      </ScrollView>
      {(action !== undefined || secondaryAction !== undefined) && (
        <View style={styles.actions}>
          {action !== undefined && (
            <ActionButton
              icon={action.icon}
              loading={action.loading}
              disabled={action.loading}
              onPress={action.onPress}
            >
              {action.label}
            </ActionButton>
          )}
          {secondaryAction !== undefined && (
            <ActionButton variant="text" onPress={secondaryAction.onPress}>
              {secondaryAction.label}
            </ActionButton>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  middle: {
    flexGrow: 1,
    alignItems: "center",
    gap: SPACING.md - 2,
    paddingHorizontal: SPACING.xl,
  },
  // The boards hold the block a little over the middle.
  above: { flex: 1 },
  below: { flex: 1.4 },
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    marginBottom: SPACING.xs + SPACING.xxs,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: { textAlign: "center" },
  hint: { fontSize: 17, lineHeight: 25 },
  actions: {
    gap: SPACING.xs,
    paddingHorizontal: SCREEN_PADDING + SPACING.xs,
    paddingBottom: SPACING.md,
  },
});

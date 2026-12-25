import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { ActionButton } from "@/core/ui/action-button";
import { useCardSurface, useV2Colors } from "@/core/ui/scheme-colors";
import { BRAND_TYPE, ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";

interface EmptyCardProps {
  icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
  title: string;
  hint?: string;
  action: { label: string; onPress: () => void; testID?: string };
}

const DISC = 56;

/**
 * An empty tab as the boards draw it: one white card with a green disc, the
 * title, a line of explanation and the one button that starts the list.
 */
export function EmptyCard({ icon, title, hint, action }: EmptyCardProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const v2 = useV2Colors();

  return (
    <View style={[styles.card, cardSurface]}>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.disc, { backgroundColor: v2.accentWash }]}
      >
        <MaterialCommunityIcons
          name={icon}
          size={ICON_SIZE.lg}
          color={v2.accentInk}
        />
      </View>
      <Text
        accessibilityRole="header"
        style={[
          BRAND_TYPE.emptyTitle,
          styles.centered,
          { color: theme.colors.onSurface },
        ]}
      >
        {title}
      </Text>
      {hint !== undefined && (
        <Text
          variant="bodyLarge"
          style={[styles.centered, { color: theme.colors.onSurfaceVariant }]}
        >
          {hint}
        </Text>
      )}
      <ActionButton
        variant="primary"
        testID={action.testID}
        onPress={action.onPress}
      >
        {action.label}
      </ActionButton>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.card,
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.md,
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: { textAlign: "center" },
});

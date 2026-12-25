import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";

interface PropagationChoiceProps {
  title: string;
  description: string;
  isSelected: boolean;
  onPress: () => void;
}

/** One of the two answers of « Et novembre ? »: tinted and ringed when chosen. */
export function PropagationChoice({
  title,
  description,
  isSelected,
  onPress,
}: PropagationChoiceProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();

  return (
    <Pressable
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      style={[
        styles.choice,
        isSelected
          ? {
              backgroundColor: v2.accentWash,
              borderColor: theme.colors.primary,
              borderWidth: 1.5,
            }
          : { backgroundColor: theme.colors.surface, borderColor: v2.line2 },
      ]}
    >
      <View style={styles.text}>
        <Text style={[styles.title, { color: theme.colors.onSurface }]}>
          {title}
        </Text>
        <Text
          style={[
            styles.description,
            {
              color: isSelected ? v2.accentInk : theme.colors.onSurfaceVariant,
            },
          ]}
        >
          {description}
        </Text>
      </View>
      {isSelected && (
        <View style={[styles.mark, { backgroundColor: theme.colors.primary }]}>
          <MaterialCommunityIcons
            name="check"
            size={ICON_SIZE.sm}
            color={theme.colors.onPrimary}
            importantForAccessibility="no"
          />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm + SPACING.xs,
    padding: SPACING.md - 2,
    borderRadius: RADIUS.formCard,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  description: { fontSize: 14, lineHeight: 20 },
  mark: {
    width: ICON_SIZE.lg,
    height: ICON_SIZE.lg,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

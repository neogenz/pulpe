import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { AccessibilityState } from "react-native";
import { Pressable, StyleSheet, Text } from "react-native";
import { useTheme } from "react-native-paper";

import { useRipple } from "./ripple";
import { useV2Colors } from "./scheme-colors";
import { EMPHASIS, ICON_SIZE, RADIUS, SPACING } from "./theme";

interface ChoiceChipProps {
  label: string;
  /** What the choice holds, quieter than its name: « reste 88 ». */
  detail?: string;
  isSelected?: boolean;
  /** A chip that opens a longer list shows the board's chevron. */
  hasChevron?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
}

/**
 * One answer to a question of a sheet, as the boards' `.chip`: a white pill
 * ringed by a hairline; chosen, the pale green wash ringed in the action green
 * and a check before the name.
 */
export function ChoiceChip({
  label,
  detail,
  isSelected = false,
  hasChevron = false,
  disabled = false,
  onPress,
  testID,
  accessibilityLabel,
  accessibilityState,
}: ChoiceChipProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const ink = isSelected ? v2.accentInk : theme.colors.onSurface;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{
        selected: isSelected,
        disabled,
        ...accessibilityState,
      }}
      // The pill measures 32 to 36 high depending on the font; the slop brings the target to 48 at worst.
      hitSlop={{ top: SPACING.sm, bottom: SPACING.sm }}
      style={[
        styles.chip,
        {
          backgroundColor: isSelected ? v2.accentWash : theme.colors.surface,
          borderColor: isSelected ? theme.colors.primary : v2.line2,
          borderWidth: isSelected ? 1.5 : 1,
        },
        disabled && styles.disabled,
      ]}
    >
      {isSelected && (
        <MaterialCommunityIcons
          name="check"
          size={ICON_SIZE.sm}
          color={ink}
          importantForAccessibility="no"
        />
      )}
      <Text style={[styles.label, { color: ink }]}>
        {label}
        {detail !== undefined && (
          <Text
            style={[
              styles.detail,
              {
                color: isSelected
                  ? v2.accentInk
                  : theme.colors.onSurfaceVariant,
              },
            ]}
          >
            {` ${detail}`}
          </Text>
        )}
      </Text>
      {hasChevron && (
        <MaterialCommunityIcons
          name="chevron-right"
          size={ICON_SIZE.sm}
          color={ink}
          importantForAccessibility="no"
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs + SPACING.xs / 2,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  detail: { fontSize: 13, fontWeight: "500" },
  disabled: { opacity: EMPHASIS.disabled },
});

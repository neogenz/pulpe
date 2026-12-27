import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { IconButton, useTheme } from "react-native-paper";

import { useV2Colors } from "./scheme-colors";
import { ENTRY_COLORS, RADIUS, TOUCH_TARGET } from "./theme";

interface DiscControlProps {
  icon: ComponentProps<typeof IconButton>["icon"];
  label: string;
  onPress: () => void;
  /** `forest` is the translucent white disc of a control laid on the entry's green. */
  tone?: "paper" | "forest";
  disabled?: boolean;
  testID?: string;
}

/**
 * The round control at the corner of a screen, as the boards draw it: the ink
 * glyph in a paper disc (`gbtn`), or a white one in a pale disc on the forest.
 * 48 to touch, 44 on the boards.
 */
export function DiscControl({
  icon,
  label,
  onPress,
  tone = "paper",
  disabled,
  testID,
}: DiscControlProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const isForest = tone === "forest";

  return (
    <IconButton
      testID={testID}
      icon={icon}
      mode="contained"
      containerColor={isForest ? ENTRY_COLORS.wash : theme.colors.surface}
      iconColor={isForest ? ENTRY_COLORS.ink : theme.colors.onSurface}
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={label}
      style={[styles.disc, { borderColor: isForest ? "transparent" : v2.line }]}
    />
  );
}

const styles = StyleSheet.create({
  disc: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    margin: 0,
    borderRadius: RADIUS.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

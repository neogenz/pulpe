import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import { ICON_SIZE, RADIUS, TINT_ALPHA } from "./theme";

const DIAMETER = 36;

interface IconDiscProps {
  name: ComponentProps<typeof MaterialCommunityIcons>["name"];
  /** Colours both the glyph and, faintly, the disc it sits on. */
  tint: string;
  /** Names the icon when it says something the words do not (a transfer). */
  label?: string;
}

/**
 * An icon on a disc of its own colour, which is how a row says what kind of
 * operation it is before the eye reaches the words.
 */
export function IconDisc({ name, tint, label }: IconDiscProps) {
  return (
    // Decorative: the row's words say the same. Left visible, the glyph's
    // private-use character was read aloud at the start of the row's label.
    <View
      {...(label === undefined
        ? {
            importantForAccessibility: "no-hide-descendants" as const,
            accessibilityElementsHidden: true,
          }
        : {
            accessible: true,
            accessibilityLabel: label,
            accessibilityRole: "image" as const,
          })}
      style={[styles.disc, { backgroundColor: `${tint}${TINT_ALPHA.icon}` }]}
    >
      <MaterialCommunityIcons name={name} size={ICON_SIZE.md} color={tint} />
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    width: DIAMETER,
    height: DIAMETER,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

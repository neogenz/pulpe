import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";

import { RADIUS, SPACING, TINT_ALPHA } from "@/core/ui/theme";

interface StateChipProps {
  /** One colour carries both the wash and the ink — the meaning of the state. */
  tint: string;
  /** A wash the board paints itself, where the faint tint of `tint` is not it. */
  wash?: string;
  /** One or two words. A chip names a state; it does not explain it. */
  children: ReactNode;
}

/**
 * A state or a piece of information, on a wash of its own colour —
 * `PulpeChip.semantic` on iOS. Not pressable: a chip that does something is a
 * `FilterChip`, and the two families must not look alike.
 */
export function StateChip({ tint, wash, children }: StateChipProps) {
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: wash ?? `${tint}${TINT_ALPHA.surface}` },
      ]}
    >
      <Text variant="labelMedium" style={[styles.label, { color: tint }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm + SPACING.xs,
    paddingVertical: SPACING.xs + SPACING.xxs,
    borderRadius: RADIUS.full,
  },
  label: { fontWeight: "700" },
});

import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useV2Colors } from "./scheme-colors";
import { ICON_SIZE, RADIUS, SPACING } from "./theme";

/** The sunk block at the top of a sheet that says what the sheet will and will not do. */
export function InfoBanner({
  children,
  icon = "information-outline",
}: {
  children: string;
  icon?: ComponentProps<typeof MaterialCommunityIcons>["name"];
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  return (
    <View style={[styles.banner, { backgroundColor: v2.sunk }]}>
      <MaterialCommunityIcons
        name={icon}
        size={ICON_SIZE.md}
        color={theme.colors.onSurfaceVariant}
        importantForAccessibility="no"
      />
      <Text style={[styles.text, { color: theme.colors.onSurface }]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm + 2,
    paddingVertical: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.tile,
  },
  text: { flex: 1, fontSize: 15, lineHeight: 21 },
});

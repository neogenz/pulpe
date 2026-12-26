import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, Text, View } from "react-native";

import { useFinancialColors } from "./scheme-colors";
import { ICON_SIZE, SPACING } from "./theme";

/**
 * What an entry screen refuses, in red under the field it concerns, as the
 * boards' `.acs-err`: the icon, then the sentence. Red and not the amber of
 * `FieldError`: nothing here is a budget overrun, a refused password is.
 * Announced when it appears, as any form error is.
 */
export function EntryError({ children }: { children: string }) {
  const { destructive } = useFinancialColors();

  return (
    <View
      accessibilityLiveRegion="polite"
      accessible
      accessibilityLabel={children}
      style={styles.row}
    >
      <MaterialCommunityIcons
        name="alert-circle-outline"
        size={ICON_SIZE.sm}
        color={destructive}
        importantForAccessibility="no"
        style={styles.icon}
      />
      <Text style={[styles.text, { color: destructive }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm - 2,
    paddingHorizontal: SPACING.xs,
  },
  icon: { marginTop: 1 },
  text: { flex: 1, fontSize: 14, lineHeight: 20 },
});

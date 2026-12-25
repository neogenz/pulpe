import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, RADIUS } from "@/core/ui/theme";

const DIAMETER = 28;

/**
 * The small disc before a line of an onboarding card: grey for a charge, the
 * green wash for a saving. Decorative, the line's name says the same.
 */
export function LineDisc({
  name,
  isSaving = false,
}: {
  name: ComponentProps<typeof MaterialCommunityIcons>["name"];
  isSaving?: boolean;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.disc,
        { backgroundColor: isSaving ? v2.accentWash : v2.sunk },
      ]}
    >
      <MaterialCommunityIcons
        name={name}
        size={ICON_SIZE.sm}
        color={isSaving ? v2.accentInk : theme.colors.onSurfaceVariant}
      />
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

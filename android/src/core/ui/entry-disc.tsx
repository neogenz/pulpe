import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useFinancialColors, useV2Colors } from "./scheme-colors";
import { ENTRY, RADIUS } from "./theme";

interface EntryDiscProps {
  /** Left out when the disc holds something else: a spinner. */
  icon?: ComponentProps<typeof MaterialCommunityIcons>["name"];
  /** `ochre` says « dépassé », here « ce lien n'est plus valable »: not an alarm. */
  tone?: "green" | "ochre";
  size?: number;
  children?: ReactNode;
}

/**
 * The disc above the title of an entry screen, the boards' `.idisc`: a pale
 * green one, or a pale ochre one when the screen says something went stale.
 */
export function EntryDisc({
  icon,
  tone = "green",
  size = ENTRY.disc,
  children,
}: EntryDiscProps) {
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const isOchre = tone === "ochre";

  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.disc,
        {
          width: size,
          height: size,
          backgroundColor: isOchre ? v2.overWash : v2.accentWash,
        },
      ]}
    >
      {icon !== undefined && (
        <MaterialCommunityIcons
          name={icon}
          size={Math.round(size / 2)}
          color={isOchre ? financial.overBudget : v2.accentInk}
        />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  disc: {
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

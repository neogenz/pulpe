import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { SheetCaption, SheetLabel } from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";

/** Where a card's title and footnote start on the boards: inside the card's corner. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <View style={styles.label}>
      <SheetLabel>{children}</SheetLabel>
    </View>
  );
}

export function GroupFootnote({ children }: { children: ReactNode }) {
  return <SheetCaption style={styles.footnote}>{children}</SheetCaption>;
}

const styles = StyleSheet.create({
  // The label already carries 4 of the 16.
  label: { paddingLeft: SPACING.md - SPACING.xs },
  footnote: { paddingLeft: SPACING.md },
});

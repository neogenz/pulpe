import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { usePushOnce } from "@/core/navigation/push-once";
import { AccountAction, AmountsToggleAction } from "@/core/ui/bar-actions";
import { ScreenAppBar } from "@/core/ui/screen-app-bar";
import { SCREEN_PADDING, SPACING } from "@/core/ui/theme";

interface TabHeaderProps {
  title: string;
  /** Actions of the tab itself, before the account. */
  trailing?: ReactNode;
  /** The eye that hides the amounts. */
  hasAmounts?: boolean;
  /** The avatar, which opens Compte in the stack of the tab it sits on. */
  hasAccount?: boolean;
}

/**
 * The head the four tabs wear, as the boards draw it: the eye and the avatar
 * alone in the bar, then the title as a large Poppins heading in the content.
 * Paper adds the status bar height itself, so the screen underneath must not
 * ask the safe area for the top edge as well.
 */
export function TabHeader({
  title,
  trailing,
  hasAmounts = true,
  hasAccount = true,
}: TabHeaderProps) {
  const push = usePushOnce();

  return (
    <ScreenAppBar largeTitle={title}>
      <View style={styles.spacer} />
      <View style={styles.actions}>
        {hasAmounts && <AmountsToggleAction />}
        {trailing}
        {hasAccount && <AccountAction onPress={() => push("/settings")} />}
      </View>
    </ScreenAppBar>
  );
}

const styles = StyleSheet.create({
  spacer: { flex: 1 },
  // The bar's own 4 already sits at the edge: the boards keep 16 from it.
  actions: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: SCREEN_PADDING - SPACING.xs,
  },
});

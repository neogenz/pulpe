import { useState } from "react";
import { StyleSheet } from "react-native";
import { FAB, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { FAB_CLEARANCE, RADIUS, SPACING } from "@/core/ui/theme";
import { TransactionSheet } from "@/features/transactions/components/transaction-sheet";

import type { LoadedMonth } from "./month-page";

/** The bottom padding a page spends so its last row clears the button. */
export const MONTH_FAB_CLEARANCE = FAB_CLEARANCE;

interface MonthAddFabProps {
  month: LoadedMonth;
  /** Steps aside while the list scrolls down, see `useFabOnScroll`. */
  isVisible: boolean;
  /** Another sheet is up: the button would sit over its form. */
  isCovered?: boolean;
}

/**
 * The round « + » of the home, on the pages pushed from it: adding a movement
 * is one tap away wherever the month's movements are read.
 */
export function MonthAddFab({
  month,
  isVisible,
  isCovered = false,
}: MonthAddFabProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);

  return (
    <>
      {!isOpen && !isCovered && (
        <FAB
          testID="month-add-entry"
          visible={isVisible}
          icon="plus"
          color={theme.colors.onPrimary}
          style={[styles.fab, { backgroundColor: theme.colors.primary }]}
          onPress={() => setOpen(true)}
          accessibilityLabel={t("home.addAccessibility")}
        />
      )}
      <TransactionSheet
        isVisible={isOpen}
        onDismiss={() => setOpen(false)}
        budgetId={month.budgetId}
        currency={month.currency}
        period={month.period}
        source="add_button"
        onSaved={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    right: SPACING.md,
    bottom: SPACING.md,
    borderRadius: RADIUS.full,
  },
});

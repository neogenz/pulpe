import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { BudgetSparse } from "pulpe-shared";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatMonthName } from "@/core/ui/date-format";
import { useRipple } from "@/core/ui/ripple";
import { FormModal } from "@/core/ui/sheet";
import { ICON_SIZE, ROW, SPACING } from "@/core/ui/theme";

interface MonthPickerSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  /** The viewed year and any boundary neighbor, oldest first. */
  months: BudgetSparse[];
  currentBudgetId: string;
  onSelect: (budgetId: string) => void;
}

/**
 * « Aller à un autre mois »: every month with a budget, as a plain list. The
 * month screen carries no tab rail any more; its menu opens this sheet.
 */
export function MonthPickerSheet({
  isVisible,
  onDismiss,
  months,
  currentBudgetId,
  onSelect,
}: MonthPickerSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const ripple = useRipple();
  const anchorYear = months.find((month) => month.id === currentBudgetId)?.year;

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("budgets.detail.menu.goToMonth")}
    >
      <View accessibilityLabel={t("budgets.detail.monthSelector")}>
        {months.map((month) => {
          const isSelected = month.id === currentBudgetId;
          return (
            <Pressable
              key={month.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              android_ripple={ripple}
              onPress={() => onSelect(month.id)}
              style={styles.row}
            >
              <Text
                variant="titleMedium"
                style={[
                  styles.label,
                  { color: theme.colors.onSurface },
                  isSelected && styles.selected,
                ]}
              >
                {tabLabel(month, anchorYear, locale)}
              </Text>
              {isSelected && (
                <MaterialCommunityIcons
                  name="check"
                  size={ICON_SIZE.md}
                  color={theme.colors.primary}
                />
              )}
            </Pressable>
          );
        })}
      </View>
    </FormModal>
  );
}

/**
 * "Mai" among its own year's months, "Mai 2025" once the year differs from the
 * one being looked at — the suffix appears exactly where it disambiguates, and
 * nowhere else, because the title above already names the year.
 */
export function tabLabel(
  month: BudgetSparse,
  anchorYear: number | undefined,
  locale = "fr",
): string {
  const name = formatMonthName(month.month ?? 1, month.year ?? 0, locale);
  return month.year === anchorYear ? name : `${name} ${month.year}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: ROW.minHeight,
    paddingHorizontal: SPACING.md,
  },
  label: { textTransform: "capitalize" },
  selected: { fontWeight: "700" },
});

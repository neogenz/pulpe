import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { SectionHeader } from "@/core/ui/section-header";
import { StateChip } from "@/core/ui/state-chip";
import { SPACING } from "@/core/ui/theme";

interface SeparatedAccountHeaderProps {
  accountName: string;
  income: number;
  expenses: number;
  currency: SupportedCurrency;
}

/** The title of a separated account's movements: they sit outside every budget total. */
export function SeparatedAccountHeader({
  accountName,
  income,
  expenses,
  currency,
}: SeparatedAccountHeaderProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.header}>
      <SectionHeader
        title={accountName}
        subtitle={t("budgets.detail.separated.totals", {
          income: formatCurrency(income, currency),
          expenses: formatCurrency(expenses, currency),
        })}
      />
      <View style={styles.badge}>
        <StateChip tint={theme.colors.primary}>
          {t("netWorth.account.separatedBadge")}
        </StateChip>
      </View>
      <Text
        variant="bodySmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("budgets.detail.separated.note")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.xs },
  badge: { flexDirection: "row" },
});

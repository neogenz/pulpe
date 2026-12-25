import {
  FEATURE_FLAGS,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { useFeatureFlag } from "@/core/observability/feature-flags";
import { SPACING } from "@/core/ui/theme";

import { useNetWorth } from "../net-worth-queries";

interface ExpenseSuggestionProps {
  kind: TransactionKind;
  savingsGoalId: string | null;
  amount: number | null;
  counterpartId: string | null;
  currency: SupportedCurrency;
  onConvert: () => void;
}

/**
 * An Épargne paid into an account set apart, with no goal, is usually money
 * that gets spent: offer to make it an Expense.
 */
export function ExpenseSuggestion({
  kind,
  savingsGoalId,
  amount,
  counterpartId,
  currency,
  onConvert,
}: ExpenseSuggestionProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isFlagOn = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const assets = useNetWorth(isFlagOn).data?.assets ?? [];
  const isSeparated = assets.some(
    (asset) => asset.id === counterpartId && asset.separatedFromBudget,
  );
  if (
    !isFlagOn ||
    kind !== "saving" ||
    savingsGoalId !== null ||
    amount === null ||
    amount <= 0 ||
    !isSeparated
  ) {
    return null;
  }

  return (
    <View style={styles.box}>
      <Text
        variant="bodySmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("netWorth.link.expenseSuggestion", {
          amount: formatAmount(amount, currency),
        })}
      </Text>
      <ActionButton variant="text" onPress={onConvert}>
        {t("netWorth.link.makeExpense")}
      </ActionButton>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: SPACING.xs, alignItems: "flex-start" },
});

import { type SupportedCurrency } from "pulpe-shared";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import { FormCard } from "@/core/ui/sheet-parts";
import { BRAND_TYPE, SHEET, SPACING } from "@/core/ui/theme";

import type { OnboardingTransaction } from "../onboarding-transaction";
import { lineIcon } from "../suggestions";
import { GroupLabel } from "./group-label";
import { LineDisc } from "./line-disc";

/**
 * What the user has added so far on this step, one bare line each: the glyph,
 * the name and the amount, a tap editing it. Empty renders nothing rather than
 * an empty-state card: the step already says what it is asking for.
 */
export function TransactionList({
  title,
  transactions,
  currency,
  onEdit,
}: {
  title: string;
  transactions: readonly OnboardingTransaction[];
  currency: SupportedCurrency;
  onEdit: (transaction: OnboardingTransaction) => void;
}) {
  const theme = useTheme();
  const ripple = useRipple();
  const { t } = useTranslation();
  if (transactions.length === 0) return null;

  return (
    <View style={styles.section}>
      <GroupLabel>{title}</GroupLabel>
      <FormCard>
        {transactions.map((transaction) => (
          <Pressable
            key={transaction.id}
            onPress={() => onEdit(transaction)}
            android_ripple={ripple}
            accessibilityRole="button"
            accessibilityLabel={`${transaction.name}, ${formatCurrency(transaction.amount, currency)}`}
            accessibilityHint={t("common.edit")}
            style={styles.row}
          >
            <LineDisc
              name={lineIcon(transaction)}
              isSaving={transaction.type === "saving"}
            />
            <Text
              numberOfLines={1}
              style={[styles.name, { color: theme.colors.onSurface }]}
            >
              {transaction.name}
            </Text>
            <Text
              style={[BRAND_TYPE.rowEntry, { color: theme.colors.onSurface }]}
            >
              {formatAmount(transaction.amount, currency)}
            </Text>
          </Pressable>
        ))}
      </FormCard>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
  },
  name: { flex: 1, fontSize: 16, lineHeight: 22 },
});

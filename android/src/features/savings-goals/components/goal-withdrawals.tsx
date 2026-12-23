import type { SavingsGoalWithdrawal, SupportedCurrency } from "pulpe-shared";
import { View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatInstantDayShort } from "@/core/ui/date-format";
import { LedgerCard } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { LEGEND_LABEL, SPACING } from "@/core/ui/theme";

import { GoalWithdrawalRow } from "./goal-withdrawal-row";

interface GoalWithdrawalsProps {
  withdrawals: SavingsGoalWithdrawal[];
  currency: SupportedCurrency;
  /** Absent without a budget this month: a withdrawal is one of its incomes. */
  onWithdraw?: () => void;
}

/**
 * « Retraits » of a goal whose target is reached: its money is there to be
 * spent, so taking some out is offered on the page too, not only in the menu.
 */
export function GoalWithdrawals({
  withdrawals,
  currency,
  onWithdraw,
}: GoalWithdrawalsProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();

  return (
    <View style={{ gap: SPACING.sm }} testID="goal-withdrawals">
      <SectionHeader
        title={t("goals.withdrawals.title")}
        link={
          onWithdraw === undefined
            ? undefined
            : { label: t("goals.detail.menu.withdraw"), onPress: onWithdraw }
        }
      />
      {withdrawals.length > 0 && (
        <LedgerCard dividerInset={SPACING.md}>
          {withdrawals.map((withdrawal) => (
            <GoalWithdrawalRow
              key={withdrawal.transactionId}
              name={withdrawal.name}
              subtitle={t("goals.withdrawals.realizedOn", {
                date: formatInstantDayShort(
                  withdrawal.transactionDate,
                  new Date(),
                  locale,
                ),
              })}
              amount={withdrawal.amount}
              currency={currency}
              hidesCurrency
              budgetId={withdrawal.budgetId}
            />
          ))}
        </LedgerCard>
      )}
      <Text style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}>
        {t("goals.withdrawals.hint")}
      </Text>
    </View>
  );
}

import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountField } from "@/core/ui/amount-field";
import { ICON_SIZE, LEGEND_LABEL, SPACING } from "@/core/ui/theme";

import { StepScaffold } from "../components/step-scaffold";
import { TransactionDialog } from "../components/transaction-dialog";
import { TransactionList } from "../components/transaction-list";
import { canProceed } from "../onboarding-selectors";
import {
  addCustomTransaction,
  goToNextStep,
  removeCustomTransaction,
  replaceCustomTransaction,
  updateAnswers,
  useOnboardingStore,
} from "../onboarding-store";
import type { OnboardingTransaction } from "../onboarding-transaction";

export function IncomeStep({ onExit }: { onExit: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const [dialog, setDialog] = useState<null | {
    editing: OnboardingTransaction | null;
  }>(null);

  const extraIncomes = state.customTransactions.filter(
    (transaction) => transaction.type === "income",
  );

  return (
    <StepScaffold
      isCtaEnabled={canProceed(state)}
      title={t("onboarding.income.title")}
      subtitle={t("onboarding.income.subtitle")}
      onContinue={goToNextStep}
      onExit={onExit}
    >
      <View style={styles.figure}>
        <AmountField
          label={t("onboarding.income.monthlyIncome")}
          amount={state.monthlyIncome}
          currency={state.currency}
          onChange={(monthlyIncome) => updateAnswers({ monthlyIncome })}
          variant="display"
          autoFocus
        />
      </View>

      <View style={styles.privacy}>
        <MaterialCommunityIcons
          name="lock-outline"
          size={ICON_SIZE.xs + 2}
          color={theme.colors.onSurfaceVariant}
          importantForAccessibility="no"
          style={styles.lock}
        />
        <Text
          style={[
            LEGEND_LABEL,
            styles.privacyText,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {t("onboarding.income.privacy")}
        </Text>
      </View>

      <TransactionList
        title={t("onboarding.income.extraIncome")}
        transactions={extraIncomes}
        currency={state.currency}
        onEdit={(editing) => setDialog({ editing })}
      />

      <ActionButton
        variant="text"
        icon="plus"
        onPress={() => setDialog({ editing: null })}
        style={styles.add}
      >
        {t("onboarding.income.addIncome")}
      </ActionButton>

      {dialog !== null && (
        <TransactionDialog
          kind="income"
          currency={state.currency}
          editing={dialog.editing}
          onDismiss={() => setDialog(null)}
          onSubmit={
            dialog.editing === null
              ? addCustomTransaction
              : replaceCustomTransaction
          }
          onDelete={removeCustomTransaction}
        />
      )}
    </StepScaffold>
  );
}

const styles = StyleSheet.create({
  // The big figure sits on the question's gutter, a notch outside the fields'.
  figure: { marginHorizontal: SPACING.xs },
  privacy: {
    flexDirection: "row",
    gap: SPACING.sm - 2,
    paddingHorizontal: SPACING.xs,
  },
  lock: { marginTop: SPACING.xs - 1 },
  privacyText: { flex: 1 },
  add: { alignSelf: "flex-start" },
});

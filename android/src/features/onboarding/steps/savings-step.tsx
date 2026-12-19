import { useState } from "react";
import { StyleSheet } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";

import { OnboardingMonthHero } from "../components/onboarding-month-hero";
import { StepScaffold } from "../components/step-scaffold";
import { SuggestionGrid } from "../components/suggestion-grid";
import { TransactionDialog } from "../components/transaction-dialog";
import { TransactionList } from "../components/transaction-list";
import {
  totalCharges,
  totalIncome,
  totalSavings,
} from "../onboarding-selectors";
import {
  addCustomTransaction,
  goToNextStep,
  removeCustomTransaction,
  replaceCustomTransaction,
  useOnboardingStore,
} from "../onboarding-store";
import type { OnboardingTransaction } from "../onboarding-transaction";
import { savingSuggestions } from "../suggestions";

export function SavingsStep({ onExit }: { onExit: () => void }) {
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const [dialog, setDialog] = useState<null | {
    editing: OnboardingTransaction | null;
  }>(null);

  const customSavings = state.customTransactions.filter(
    (transaction) => transaction.type === "saving",
  );

  return (
    <StepScaffold
      isCtaEnabled
      hero={
        <OnboardingMonthHero
          income={totalIncome(state)}
          charges={totalCharges(state)}
          savings={totalSavings(state)}
          currency={state.currency}
        />
      }
      title={t("onboarding.savings.title")}
      subtitle={t("onboarding.savings.subtitle")}
      onContinue={goToNextStep}
      onExit={onExit}
    >
      <SuggestionGrid
        suggestions={savingSuggestions(state.currency, {
          saving: t("onboarding.suggestions.saving"),
          retirement: t("onboarding.suggestions.retirement"),
          retirementSwiss: t("onboarding.suggestions.retirementSwiss"),
        })}
        currency={state.currency}
      />

      <TransactionList
        title={t("onboarding.savings.items")}
        transactions={customSavings}
        currency={state.currency}
        onEdit={(editing) => setDialog({ editing })}
      />

      <ActionButton
        variant="text"
        icon="plus"
        onPress={() => setDialog({ editing: null })}
        style={styles.add}
      >
        {t("onboarding.savings.add")}
      </ActionButton>

      {dialog !== null && (
        <TransactionDialog
          kind="saving"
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

const styles = StyleSheet.create({ add: { alignSelf: "flex-start" } });

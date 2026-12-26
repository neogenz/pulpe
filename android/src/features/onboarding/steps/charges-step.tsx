import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency } from "pulpe-shared";
import { useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountField } from "@/core/ui/amount-field";
import { FormCard } from "@/core/ui/sheet-parts";
import { SHEET, SPACING } from "@/core/ui/theme";

import { GroupFootnote, GroupLabel } from "../components/group-label";
import { LineDisc } from "../components/line-disc";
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
  updateAnswers,
  useOnboardingStore,
} from "../onboarding-store";
import type { OnboardingTransaction } from "../onboarding-transaction";
import { chargeSuggestions } from "../suggestions";

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

/** One named amount of a group: its glyph, its name at the left, the bare figure at the right. */
function ChargeLine({
  icon,
  label,
  amount,
  currency,
  onChange,
}: {
  icon: IconName;
  label: string;
  amount: number | null;
  currency: SupportedCurrency;
  onChange: (amount: number | null) => void;
}) {
  return (
    <View style={styles.line}>
      <LineDisc name={icon} />
      <View style={styles.field}>
        <AmountField
          label={label}
          amount={amount}
          currency={currency}
          onChange={onChange}
          variant="inline"
        />
      </View>
    </View>
  );
}

function ChargeGroup({
  title,
  footnote,
  children,
}: {
  title: string;
  footnote?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.group}>
      <GroupLabel>{title}</GroupLabel>
      <FormCard>{children}</FormCard>
      {footnote !== undefined && <GroupFootnote>{footnote}</GroupFootnote>}
    </View>
  );
}

/**
 * The fixed charges, asked as named lines rather than a free-form list: the
 * five below cover most of what leaves an account every month, and a line with
 * a name attached is answered far more often than an empty "add a line". The
 * top of the month above them follows every figure typed.
 */
export function ChargesStep({ onExit }: { onExit: () => void }) {
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const [dialog, setDialog] = useState<null | {
    editing: OnboardingTransaction | null;
  }>(null);

  const customExpenses = state.customTransactions.filter(
    (transaction) => transaction.type === "expense",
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
      title={t("onboarding.charges.title")}
      subtitle={t("onboarding.charges.subtitle")}
      onContinue={goToNextStep}
      onExit={onExit}
    >
      <ChargeGroup title={t("onboarding.charges.housing")}>
        <ChargeLine
          icon="home-outline"
          label={t("onboarding.charges.rent")}
          amount={state.housingCosts}
          currency={state.currency}
          onChange={(housingCosts) => updateAnswers({ housingCosts })}
        />
      </ChargeGroup>

      <ChargeGroup title={t("onboarding.charges.insurance")}>
        {/* Health insurance is a mandatory Swiss line and has no French
            equivalent worth asking about, so it follows the currency. */}
        {state.currency === "CHF" ? (
          <ChargeLine
            icon="heart-pulse"
            label={t("onboarding.charges.healthInsurance")}
            amount={state.healthInsurance}
            currency={state.currency}
            onChange={(healthInsurance) => updateAnswers({ healthInsurance })}
          />
        ) : null}
        <ChargeLine
          icon="cellphone"
          label={t("onboarding.charges.phonePlan")}
          amount={state.phonePlan}
          currency={state.currency}
          onChange={(phonePlan) => updateAnswers({ phonePlan })}
        />
      </ChargeGroup>

      <ChargeGroup
        title={t("onboarding.charges.mobility")}
        footnote={t("onboarding.charges.mobilityHint")}
      >
        <ChargeLine
          icon="train"
          label={t("onboarding.charges.transport")}
          amount={state.transportCosts}
          currency={state.currency}
          onChange={(transportCosts) => updateAnswers({ transportCosts })}
        />
        <ChargeLine
          icon="car-outline"
          label={t("onboarding.charges.leasingCredit")}
          amount={state.leasingCredit}
          currency={state.currency}
          onChange={(leasingCredit) => updateAnswers({ leasingCredit })}
        />
      </ChargeGroup>

      <SuggestionGrid
        suggestions={chargeSuggestions({
          groceries: t("onboarding.suggestions.groceries"),
          diningOut: t("onboarding.suggestions.diningOut"),
          leisureSport: t("onboarding.suggestions.leisureSport"),
        })}
        currency={state.currency}
      />

      <TransactionList
        title={t("onboarding.charges.plannedItems")}
        transactions={customExpenses}
        currency={state.currency}
        onEdit={(editing) => setDialog({ editing })}
      />

      <ActionButton
        variant="text"
        icon="plus"
        onPress={() => setDialog({ editing: null })}
        style={styles.add}
      >
        {t("onboarding.charges.addExpense")}
      </ActionButton>

      {dialog !== null && (
        <TransactionDialog
          kind="expense"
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
  group: { gap: SPACING.xs },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
  },
  field: { flex: 1 },
  add: { alignSelf: "flex-start" },
});

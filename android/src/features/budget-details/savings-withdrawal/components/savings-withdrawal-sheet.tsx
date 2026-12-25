import type { BudgetPeriod, SupportedCurrency } from "pulpe-shared";
import { useState } from "react";
import { randomUUID } from "react-native-quick-crypto";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { AmountField } from "@/core/ui/amount-field";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { capitalizeFirst, formatMonthName } from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";

import {
  availableOfTitle,
  ImpactBlock,
} from "../../components/impact-confirm-sheet";
import { useCreateSavingsWithdrawal } from "../withdrawal-mutations";
import { repaymentPeriod } from "../withdrawal-gate";

const NAME_MAX_LENGTH = 100;
interface SavingsWithdrawalSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  budgetId: string;
  viewedPeriod: BudgetPeriod;
  /** What the month is short of: the amount the sheet opens on. */
  missingAmount: number;
  currency: SupportedCurrency;
  onWithdrawn: () => void;
}

/**
 * Taking from savings to cover a month, on one screen: how much, and under it
 * the two months it touches before anything is written.
 *
 * The second row is the surprising one — the money arrives now and leaves next
 * month, and a user who only saw the first half would find an unexplained
 * saving waiting for them.
 */
export function SavingsWithdrawalSheet({
  isVisible,
  onDismiss,
  budgetId,
  viewedPeriod,
  missingAmount,
  currency,
  onWithdrawn,
}: SavingsWithdrawalSheetProps) {
  const { locale, t } = useTranslation();
  const withdraw = useCreateSavingsWithdrawal();
  const opening = missingAmount > 0 ? missingAmount : null;
  // `undefined` until the user types: the sheet then follows what is short now.
  const [typed, setTyped] = useState<number | null | undefined>(undefined);
  const amount = typed === undefined ? opening : typed;
  const [source, setSource] = useState("");
  const [generation, setGeneration] = useState(0);
  // One key per intention, replayed on retry: a double tap must replay the
  // pair, never create a second one.
  const [groupId, setGroupId] = useState(() => randomUUID());

  const repayment = repaymentPeriod(viewedPeriod);
  const monthName = formatMonthName(
    viewedPeriod.month,
    viewedPeriod.year,
    locale,
  );
  const repaymentMonthName = formatMonthName(
    repayment.month,
    repayment.year,
    locale,
  );
  const defaultSource = t("budgets.actions.withdrawal.defaultSource");
  const canSubmit = amount !== null && amount > 0;

  function reset() {
    setTyped(undefined);
    setSource("");
    setGeneration((current) => current + 1);
    setGroupId(randomUUID());
  }

  function dismiss() {
    reset();
    withdraw.reset();
    onDismiss();
  }

  function submit() {
    if (amount === null || amount <= 0) return;
    const trimmed = source.trim();
    withdraw.mutate(
      {
        budgetId,
        amount,
        incomeName: trimmed === "" ? defaultSource : trimmed,
        savingName: t("budgets.actions.withdrawal.repaymentName"),
        groupId,
      },
      {
        onSuccess: () => {
          hapticSuccess();
          reset();
          onWithdrawn();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={dismiss}
      isBusy={withdraw.isPending}
      title={t("budgets.actions.withdrawal.cover")}
      footer={
        <>
          {withdraw.isError && (
            <FieldError visible>
              {t("budgets.actions.withdrawal.error")}
            </FieldError>
          )}

          <ActionButton
            onPress={submit}
            disabled={!canSubmit || withdraw.isPending}
            loading={withdraw.isPending}
          >
            {amount !== null && amount > 0
              ? t("budgets.actions.withdrawal.coverAmount", {
                  amount: formatCurrency(amount, currency),
                })
              : t("budgets.actions.withdrawal.confirm")}
          </ActionButton>
        </>
      }
    >
      {missingAmount > 0 && (
        <View style={styles.centered}>
          <SheetLabel>
            {t("budgets.actions.withdrawal.missingIn", { month: monthName })}
          </SheetLabel>
        </View>
      )}
      <AmountField
        key={`${generation}-${opening}`}
        variant="hero"
        label={t("budgets.mutations.amount")}
        amount={amount}
        currency={currency}
        onChange={setTyped}
      />

      <View>
        <SheetLabel>{t("budgets.actions.withdrawal.sourceLabel")}</SheetLabel>
        <SheetTextField
          label={t("budgets.actions.withdrawal.sourceLabel")}
          placeholder={defaultSource}
          value={source}
          onChangeText={setSource}
          maxLength={NAME_MAX_LENGTH}
        />
      </View>

      {amount !== null && amount > 0 && (
        <View style={styles.plan}>
          <SheetLabel>{t("budgets.actions.withdrawal.planTitle")}</SheetLabel>
          <FormCard>
            <PlanRow
              month={capitalizeFirst(monthName, locale)}
              note={t("budgets.actions.withdrawal.incomeNote")}
              amount={`+${formatAmount(amount, currency)}`}
            />
            <PlanRow
              month={capitalizeFirst(repaymentMonthName, locale)}
              note={t("budgets.actions.withdrawal.savingNote")}
              amount={formatAmount(amount, currency)}
            />
          </FormCard>
          {missingAmount > 0 && (
            <ImpactBlock
              tone="neutral"
              title={availableOfTitle(t, monthName)}
              before={-missingAmount}
              after={amount - missingAmount}
              currency={currency}
            />
          )}
        </View>
      )}
    </FormModal>
  );
}

function PlanRow({
  month,
  note,
  amount,
}: {
  month: string;
  note: string;
  amount: string;
}) {
  return (
    <FormRow
      label={month}
      caption={note}
      trailing={<Amount size="row">{amount}</Amount>}
    />
  );
}

const styles = StyleSheet.create({
  plan: { gap: 8 },
  centered: { alignItems: "center" },
});

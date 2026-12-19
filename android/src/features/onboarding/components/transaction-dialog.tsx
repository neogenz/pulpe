import type { SupportedCurrency } from "pulpe-shared";
import { useState } from "react";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountField } from "@/core/ui/amount-field";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { SheetTextField } from "@/core/ui/sheet-parts";
import { ImpactBlock } from "@/features/budget-details/components/impact-confirm-sheet";

import { availableAfterLine, availableToSpend } from "../onboarding-selectors";
import { useOnboardingStore } from "../onboarding-store";
import {
  createCustomTransaction,
  type OnboardingTransaction,
} from "../onboarding-transaction";

const NAME_MAX_LENGTH = 100;

/**
 * Adds or edits one hand-entered line. Editing reuses the same form so the two
 * can never accept different things; what tells them apart is whether an
 * existing line was handed in, and therefore whether its id is kept. The block
 * under the name says what the line does to the month's figure.
 */
export function TransactionDialog({
  kind,
  currency,
  editing,
  onDismiss,
  onSubmit,
  onDelete,
}: {
  kind: OnboardingTransaction["type"];
  currency: SupportedCurrency;
  /** The line being edited, or null when adding a new one. */
  editing: OnboardingTransaction | null;
  onDismiss: () => void;
  onSubmit: (transaction: OnboardingTransaction) => void;
  /** Offered when editing: the one way to take a hand-entered line back out. */
  onDelete?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const state = useOnboardingStore();
  const financial = useFinancialColors();
  const [name, setName] = useState(editing?.name ?? "");
  const [amount, setAmount] = useState<number | null>(editing?.amount ?? null);

  const isValid = name.trim().length > 0 && amount !== null && amount > 0;
  const after =
    amount === null
      ? null
      : availableAfterLine(state, kind, amount, editing?.amount);

  function submit() {
    if (!isValid) return;
    onSubmit(
      editing === null
        ? createCustomTransaction({
            name: name.trim(),
            amount,
            type: kind,
            expenseType: "fixed",
            isRecurring: true,
          })
        : { ...editing, name: name.trim(), amount },
    );
    onDismiss();
  }

  return (
    // Mounted only while open, so it is always visible; FormModal keeps the
    // pinned "Ajouter" above the keyboard.
    <FormModal
      isVisible
      onDismiss={onDismiss}
      title={t(`onboarding.transaction.title.${kind}`)}
      footer={
        <>
          <ActionButton disabled={!isValid} onPress={submit}>
            {t(
              editing === null
                ? "onboarding.transaction.add"
                : "onboarding.transaction.save",
            )}
          </ActionButton>
          {editing !== null && onDelete !== undefined && (
            <ActionButton
              variant="text"
              textColor={financial.destructive}
              onPress={() => {
                onDelete(editing.id);
                onDismiss();
              }}
            >
              {t("onboarding.transaction.remove")}
            </ActionButton>
          )}
        </>
      }
    >
      <AmountField
        label={t("onboarding.transaction.monthlyAmount")}
        caption={t("onboarding.transaction.every")}
        amount={amount}
        currency={currency}
        onChange={setAmount}
        variant="hero"
        autoFocus
      />
      <SheetTextField
        label={t("onboarding.transaction.name")}
        placeholder={t(`onboarding.transaction.placeholder.${kind}`)}
        value={name}
        onChangeText={setName}
        maxLength={NAME_MAX_LENGTH}
      />
      {after !== null && amount !== null && amount > 0 && (
        <ImpactBlock
          title={t("budgets.detail.hero.available")}
          tone={after < 0 ? "over" : "ok"}
          before={availableToSpend(state)}
          after={after}
          // « Elle rejoint tes charges » would be wrong for a line already in them.
          note={
            editing === null
              ? t(`onboarding.transaction.impact.${kind}`)
              : undefined
          }
          currency={currency}
        />
      )}
    </FormModal>
  );
}

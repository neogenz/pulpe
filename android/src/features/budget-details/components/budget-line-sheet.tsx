import {
  keptCounterpart,
  type BudgetLine,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import { useEffect, useState } from "react";
import { randomUUID } from "react-native-quick-crypto";
import { StyleSheet, View } from "react-native";
import { Button, Text, TextInput, useTheme } from "react-native-paper";

import { kindOptions } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { hapticSuccess } from "@/core/ui/haptics";
import { AmountField } from "@/core/ui/amount-field";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormModal } from "@/core/ui/sheet";
import { SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import { AccountField } from "@/features/net-worth/components/account-field";
import { ExpenseSuggestion } from "@/features/net-worth/components/expense-suggestion";
import {
  useAccountSelection,
  useCounterpartChoices,
} from "@/features/net-worth/use-account-selection";
import { refetchStaleNetWorth } from "@/features/net-worth/net-worth-queries";
import { useEffectContext } from "@/features/net-worth/use-effect-context";
import { useBudgetDetails } from "@/features/budgets/budget-queries";

import {
  budgetLineDraftFrom,
  budgetLineDraftHint,
  buildBudgetLineCreate,
  buildBudgetLineUpdate,
  emptyBudgetLineDraft,
  isBudgetLineDraftSubmittable,
  type BudgetLineDraft,
} from "../budget-line-draft";
import {
  useCreateBudgetLine,
  useUpdateBudgetLine,
} from "../budget-line-mutations";
import { effectOf, lineItem, monthOf } from "../month-impact";
import { SpreadFormSection } from "../spread/components/spread-form-section";

import {
  effectBlockFor,
  ImpactBlock,
  separatedAccountNote,
} from "./impact-confirm-sheet";
import { SavingsGoalLinks } from "./savings-goal-links";
import { useCreateSpread } from "../spread/spread-queries";
import {
  DEFAULT_SPREAD_LENGTH,
  selectedPeriods,
  type SpreadMode,
  type SpreadPeriod,
  spreadWindow,
  spreadWindowProblem,
} from "../spread/spread-window";

const NAME_MAX_LENGTH = 100;

/** The three answers of « Quand ? » (`SpreadModeToggle.swift`). */
type When = "fixed" | "one_off" | "spread";

interface BudgetLineSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  budgetId: string;
  /** The month this budget covers — where a spread window starts. */
  anchor: SpreadPeriod;
  currency: SupportedCurrency;
  /** Absent when creating; the line being corrected otherwise. */
  line?: BudgetLine;
  /** « Chaque mois » writes into the model, so a closed month cannot take it. */
  isEveryMonthDisabled?: boolean;
  /** The nature a new forecast opens on, when the user asked from one section's « Ajouter ». */
  initialKind?: TransactionKind;
  onSaved: () => void;
}

/**
 * One sheet for both writing a forecast and correcting one. They ask the same
 * four questions in the same order, and splitting them would have meant two
 * files drifting apart over the wording of "Chaque mois".
 */
export function BudgetLineSheet({
  isVisible,
  onDismiss,
  budgetId,
  anchor,
  currency,
  line,
  isEveryMonthDisabled = false,
  initialKind,
  onSaved,
}: BudgetLineSheetProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const create = useCreateBudgetLine();
  const update = useUpdateBudgetLine();
  const spread = useCreateSpread();
  const startingDraft = (): BudgetLineDraft =>
    line === undefined
      ? {
          ...emptyBudgetLineDraft(),
          ...(initialKind !== undefined && { kind: initialKind }),
          ...(isEveryMonthDisabled && { recurrence: "one_off" as const }),
        }
      : budgetLineDraftFrom(line);
  const [draft, setDraft] = useState<BudgetLineDraft>(startingDraft);
  // Bumped on reset. The amount field holds its own text, so clearing the
  // number behind it is not enough to clear what is on screen.
  const [generation, setGeneration] = useState(0);
  const [isSpread, setSpread] = useState(false);
  const [spreadMode, setSpreadMode] = useState<SpreadMode>("total");
  const [spreadLength, setSpreadLength] = useState(DEFAULT_SPREAD_LENGTH);
  const [deselected, setDeselected] = useState<string[]>([]);
  // One key per intention, replayed unchanged on a retry: a request that fails
  // after the rows were written must not leave a second group behind.
  const [spreadGroupId, setSpreadGroupId] = useState(() => randomUUID());
  const isEditing = line !== undefined;
  // A saved Revenu keeps its origin: the « Compte » then offers no separated account.
  const savedOrigin =
    line?.kind === "income" && draft.kind === "income" ? draft.assetId : null;
  const account = useAccountSelection(
    line?.accountId ?? null,
    !isEditing,
    savedOrigin,
    draft.assetId,
  );
  const isPlannedWithdrawal = line?.sourceSavingsGoalId != null;
  const accountId = account.isOffered
    ? account.account
    : (line?.accountId ?? null);
  const counterpart = useCounterpartChoices(
    draft.kind,
    accountId,
    draft.assetId,
  );
  const isOriginFrozen = isEditing && draft.kind === "income";
  const isCounterpartShown =
    counterpart.isOffered && !isPlannedWithdrawal && !isOriginFrozen;
  const frozenOrigin = isOriginFrozen
    ? counterpart.accounts.find((asset) => asset.id === draft.assetId)
    : undefined;
  const stored = line && {
    kind: line.kind,
    accountId: line.accountId ?? null,
    counterpartId: line.assetId ?? null,
  };
  // A spread is a shape of expense, and a revenue has no shape to spread.
  const canSpread = !isEditing && draft.kind !== "income";
  const cells = spreadWindow(anchor, spreadLength, deselected);
  const isSpreading = isSpread && canSpread;
  const when: When = isSpreading ? "spread" : draft.recurrence;
  // Spreading says which side of the division the amount is on.
  const amountCaption =
    when === "fixed"
      ? "perMonth"
      : when === "spread"
        ? spreadMode === "total"
          ? "inTotal"
          : "perMonth"
        : null;
  const whenOptions: { value: When; label: string; disabled?: boolean }[] = [
    {
      value: "fixed",
      label: t("vocabulary.recurrence.fixed"),
      disabled: isPlannedWithdrawal || isEveryMonthDisabled,
    },
    {
      value: "one_off",
      label: t("vocabulary.recurrence.one_off"),
      disabled: isPlannedWithdrawal,
    },
    ...(canSpread
      ? [{ value: "spread" as const, label: t("budgets.detail.spread") }]
      : []),
  ];
  const mutation = isSpreading ? spread : isEditing ? update : create;
  const details = useBudgetDetails(budgetId);
  const effectContext = useEffectContext(details.data?.separatedAccounts);
  // A pointing only marks the accounts stale and this sheet stays mounted: reread when it opens.
  useEffect(() => {
    if (isVisible) void refetchStaleNetWorth();
  }, [isVisible]);
  const effect =
    details.data === undefined ||
    isSpreading ||
    draft.amount === null ||
    draft.amount <= 0
      ? null
      : effectOf(
          monthOf(details.data),
          effectContext,
          line === undefined ? null : lineItem(line),
          {
            type: "budgetLine",
            id: line?.id,
            kind: draft.kind,
            amount: draft.amount,
            accountId,
            assetId: draft.assetId,
            checkedAt: line?.checkedAt ?? null,
          },
        );

  function change(changes: Partial<BudgetLineDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  function changeKind(kind: TransactionKind) {
    change({
      kind,
      assetId: keptCounterpart(counterpart.accounts, {
        from: { kind: draft.kind, counterpartId: draft.assetId },
        to: { kind, accountId },
        stored: stored ?? null,
      }),
    });
  }

  function changeAccount(id: string | null) {
    account.setAccount(id);
    change({
      assetId: keptCounterpart(counterpart.accounts, {
        from: { kind: draft.kind, counterpartId: draft.assetId },
        to: { kind: draft.kind, accountId: id },
        stored: stored ?? null,
      }),
    });
  }

  function changeCounterpart(id: string | null) {
    change({ assetId: id });
  }

  function reset() {
    setDraft(startingDraft());
    setGeneration((current) => current + 1);
    setSpread(false);
    setSpreadMode("total");
    setSpreadLength(DEFAULT_SPREAD_LENGTH);
    setDeselected([]);
    // A new form is a new intention, so it gets its own idempotency key.
    setSpreadGroupId(randomUUID());
    account.reset();
  }

  function dismiss() {
    reset();
    create.reset();
    update.reset();
    spread.reset();
    onDismiss();
  }

  function submit() {
    if (!isBudgetLineDraftSubmittable(draft)) return;

    const onSuccess = () => {
      hapticSuccess();
      reset();
      onSaved();
    };

    if (isSpreading && draft.amount !== null && draft.kind !== "income") {
      if (spreadWindowProblem(cells, 1) !== null) return;
      spread.mutate(
        {
          name: draft.name.trim(),
          kind: draft.kind,
          mode: spreadMode,
          months: selectedPeriods(cells),
          ...(spreadMode === "total"
            ? { totalAmount: draft.amount }
            : { perMonthAmount: draft.amount }),
          spreadGroupId,
          ...(draft.assetId !== null ? { assetId: draft.assetId } : {}),
          ...account.create,
        },
        { onSuccess },
      );
      return;
    }

    if (line === undefined) {
      create.mutate(
        { ...buildBudgetLineCreate(draft, budgetId), ...account.create },
        { onSuccess },
      );
      return;
    }
    update.mutate(
      { ...buildBudgetLineUpdate(draft, line), ...account.change },
      { onSuccess },
    );
  }

  const problem = budgetLineDraftHint(draft);
  const nameLabel = t("budgets.mutations.name");

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={dismiss}
      isBusy={mutation.isPending}
      title={t(
        `budgets.mutations.forecast.${isEditing ? "editTitle" : "createTitle"}`,
      )}
      footer={
        <>
          {mutation.isError && (
            <FieldError visible>
              {t("budgets.mutations.forecast.error")}
            </FieldError>
          )}

          <Button
            mode="contained"
            onPress={submit}
            disabled={
              !isBudgetLineDraftSubmittable(draft) || mutation.isPending
            }
            loading={mutation.isPending}
          >
            {t(
              `budgets.mutations.${isEditing ? "save" : isSpreading ? "spread" : "add"}`,
            )}
          </Button>

          {problem !== null && (
            <Text
              variant="labelMedium"
              style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
            >
              {t(`budgets.mutations.validation.${problem}`)}
            </Text>
          )}
        </>
      }
    >
      {line !== undefined && (
        <SavingsGoalLinks line={line} onNavigate={dismiss} />
      )}

      <SegmentedPicker
        value={draft.kind}
        onValueChange={(kind) => changeKind(kind as TransactionKind)}
        buttons={kindOptions(t).map((button) => ({
          ...button,
          disabled: isPlannedWithdrawal,
        }))}
      />

      <AmountField
        key={generation}
        label={
          isSpreading && spreadMode === "total"
            ? t("budgets.mutations.forecast.totalAmount")
            : isSpreading
              ? t("budgets.mutations.forecast.monthlyAmount")
              : t("budgets.mutations.forecast.plannedAmount")
        }
        amount={draft.amount}
        currency={currency}
        onChange={(amount) => change({ amount })}
      />
      {amountCaption !== null && (
        <Text
          variant="labelMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {t(`budgets.mutations.forecast.${amountCaption}`)}
        </Text>
      )}

      <TextInput
        mode="outlined"
        label={nameLabel}
        accessibilityLabel={nameLabel}
        placeholder={t(`budgets.mutations.forecast.placeholders.${draft.kind}`)}
        value={draft.name}
        onChangeText={(name) => change({ name })}
        maxLength={NAME_MAX_LENGTH}
      />

      {account.isOffered && (
        <AccountField
          kind={draft.kind}
          choices={account.choices}
          value={account.account}
          onChange={changeAccount}
        />
      )}

      {isCounterpartShown && (
        <AccountField
          testID="counterpart-field"
          label={counterpart.label}
          choices={counterpart.choices}
          value={draft.assetId}
          onChange={changeCounterpart}
        />
      )}

      {frozenOrigin !== undefined && (
        <Text
          variant="bodyMedium"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {`${t("netWorth.link.drawnFrom")} · ${frozenOrigin.name}`}
        </Text>
      )}

      {isCounterpartShown && (
        <ExpenseSuggestion
          kind={draft.kind}
          savingsGoalId={line?.savingsGoalId ?? null}
          amount={draft.amount}
          counterpartId={draft.assetId}
          currency={currency}
          onConvert={() => change({ kind: "expense" })}
        />
      )}

      {effect !== null && (
        <ImpactBlock
          {...effectBlockFor(t, effect, currency, draft.kind)}
          separatedNote={separatedAccountNote(
            t,
            accountId !== null && effectContext.separatedIds.has(accountId)
              ? effectContext.accountNames.get(accountId)
              : undefined,
            draft.kind,
          )}
          currency={currency}
        />
      )}

      <View style={styles.when}>
        <Text
          variant="labelLarge"
          style={{ color: theme.colors.onSurfaceVariant }}
        >
          {t("budgets.mutations.forecast.when")}
        </Text>
        <SegmentedPicker
          value={when}
          accessibilityLabel={t("budgets.mutations.forecast.when")}
          onValueChange={(next) => {
            setSpread(next === "spread");
            if (next !== "spread") change({ recurrence: next });
          }}
          buttons={whenOptions}
        />
      </View>

      {isSpreading && (
        <SpreadFormSection
          cells={cells}
          mode={spreadMode}
          amount={draft.amount}
          currency={currency}
          minimumMonths={1}
          onChangeMode={setSpreadMode}
          onChangeLength={setSpreadLength}
          onToggleMonth={(key) =>
            setDeselected((current) =>
              current.includes(key)
                ? current.filter((other) => other !== key)
                : [...current, key],
            )
          }
        />
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  when: { gap: SPACING.xs },
  hint: { textAlign: "center" },
});

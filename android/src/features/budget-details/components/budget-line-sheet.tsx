import {
  keptCounterpart,
  type BudgetLine,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import { useEffect, useState } from "react";
import { randomUUID } from "react-native-quick-crypto";
import { StyleSheet, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Text, useTheme } from "react-native-paper";

import { kindOptions } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthName } from "@/core/ui/date-format";
import { hapticSuccess } from "@/core/ui/haptics";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { AmountField } from "@/core/ui/amount-field";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { ICON_SIZE, SPACING } from "@/core/ui/theme";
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
import { useBulkTemplateLines } from "@/features/templates/template-queries";

import {
  budgetLineDraftFrom,
  budgetLineDraftHint,
  buildBudgetLineCreate,
  buildBudgetLineUpdate,
  buildEveryMonthLine,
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
  availableOfTitle,
  effectBlockFor,
  ImpactBlock,
  impactBlockFor,
  separatedAccountNote,
} from "./impact-confirm-sheet";
import { SavingsGoalLinks } from "./savings-goal-links";
import { useCreateSpread } from "../spread/spread-queries";
import {
  MINIMUM_SPREAD_MONTHS,
  selectedPeriods,
  type SpreadMode,
  spreadCounterpart,
  spreadTranches,
  type SpreadPeriod,
  spreadWindow,
  spreadWindowProblem,
} from "../spread/spread-window";

const NAME_MAX_LENGTH = 100;
/** Half a year: what the board of a new forecast opens on. */
const STARTING_SPREAD_LENGTH = 6;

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
  /** `isEveryMonth`: written into the model, not in this month alone. */
  onSaved: (isEveryMonth: boolean) => void;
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
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const create = useCreateBudgetLine();
  const everyMonth = useBulkTemplateLines();
  const update = useUpdateBudgetLine();
  const spread = useCreateSpread();
  const startingDraft = (): BudgetLineDraft =>
    line === undefined
      ? {
          ...emptyBudgetLineDraft(),
          ...(initialKind !== undefined && { kind: initialKind }),
        }
      : budgetLineDraftFrom(line);
  const [draft, setDraft] = useState<BudgetLineDraft>(startingDraft);
  // Bumped on reset. The amount field holds its own text, so clearing the
  // number behind it is not enough to clear what is on screen.
  const [generation, setGeneration] = useState(0);
  const [isSpread, setSpread] = useState(false);
  const [spreadMode, setSpreadMode] = useState<SpreadMode>("total");
  const [spreadLength, setSpreadLength] = useState(STARTING_SPREAD_LENGTH);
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
  const windowProblem = spreadWindowProblem(cells, MINIMUM_SPREAD_MONTHS);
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
  const details = useBudgetDetails(budgetId);
  const templateId = details.data?.budget.templateId;
  const whenOptions: { value: When; label: string; disabled?: boolean }[] = [
    {
      value: "fixed",
      label: t("vocabulary.recurrence.fixed"),
      disabled:
        isPlannedWithdrawal || isEveryMonthDisabled || templateId === undefined,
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
  const monthName = formatMonthName(anchor.month, anchor.year, locale);
  // « Réserver 100 par mois »: the monthly share is the figure the user is committing to.
  const monthlyShare =
    draft.amount === null || draft.amount <= 0
      ? null
      : spreadMode === "perMonth"
        ? draft.amount
        : spreadCounterpart(
            "total",
            draft.amount,
            selectedPeriods(cells).length,
          );
  const submitLabel = isEditing
    ? t("budgets.mutations.save")
    : isSpreading && monthlyShare !== null && monthlyShare > 0
      ? t("budgets.mutations.forecast.reserve", {
          amount: formatAmount(monthlyShare, currency),
        })
      : t(`budgets.mutations.${isSpreading ? "spread" : "add"}`);
  const mutation = isSpreading
    ? spread
    : isEditing
      ? update
      : draft.recurrence === "fixed"
        ? everyMonth
        : create;
  const effectContext = useEffectContext(details.data?.separatedAccounts);
  // A pointing only marks the accounts stale and this sheet stays mounted: reread when it opens.
  useEffect(() => {
    if (isVisible) void refetchStaleNetWorth();
  }, [isVisible]);
  // A spread books its first share in the opened month, when that month stays selected.
  const spreadShare =
    isSpreading && draft.amount !== null && cells[0]?.isSelected
      ? (spreadTranches(
          spreadMode,
          draft.amount,
          selectedPeriods(cells).length,
        )[0] ?? null)
      : null;
  const effectAmount = isSpreading ? spreadShare : draft.amount;
  const effect =
    details.data === undefined || effectAmount === null || effectAmount <= 0
      ? null
      : effectOf(
          monthOf(details.data),
          effectContext,
          line === undefined ? null : lineItem(line),
          {
            type: "budgetLine",
            id: line?.id,
            kind: draft.kind,
            amount: effectAmount,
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
    setSpreadLength(STARTING_SPREAD_LENGTH);
    setDeselected([]);
    // A new form is a new intention, so it gets its own idempotency key.
    setSpreadGroupId(randomUUID());
    account.reset();
  }

  function dismiss() {
    reset();
    create.reset();
    everyMonth.reset();
    update.reset();
    spread.reset();
    onDismiss();
  }

  function submit() {
    if (!isBudgetLineDraftSubmittable(draft)) return;

    const succeed = (isEveryMonth: boolean) => {
      hapticSuccess();
      reset();
      onSaved(isEveryMonth);
    };
    const onSuccess = () => succeed(false);

    if (isSpreading && draft.amount !== null && draft.kind !== "income") {
      if (windowProblem !== null) return;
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

    if (line === undefined && draft.recurrence === "fixed") {
      if (templateId === undefined) return;
      everyMonth.mutate(
        {
          templateId,
          operations: {
            create: [{ ...buildEveryMonthLine(draft), ...account.create }],
            update: [],
            delete: [],
            propagateToBudgets: true,
          },
        },
        { onSuccess: () => succeed(true) },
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
  const amountDiffers = line !== undefined && draft.amount !== line.amount;
  const editCaption =
    line === undefined
      ? null
      : amountDiffers
        ? t("budgets.mutations.forecast.plannedBefore", {
            month: monthName,
            amount: formatAmount(line.amount, currency),
          })
        : t("budgets.mutations.forecast.plannedIn", { month: monthName });
  const accountRows = [
    account.isOffered && (
      <AccountField
        key="account"
        isInCard
        kind={draft.kind}
        choices={account.choices}
        value={account.account}
        onChange={changeAccount}
      />
    ),
    isCounterpartShown && (
      <AccountField
        key="counterpart"
        isInCard
        testID="counterpart-field"
        label={counterpart.label}
        choices={counterpart.choices}
        value={draft.assetId}
        onChange={changeCounterpart}
      />
    ),
    frozenOrigin !== undefined && (
      <FormRow
        key="origin"
        label={t("netWorth.link.drawnFrom")}
        value={frozenOrigin.name}
      />
    ),
  ].filter((row) => row !== false);

  // New: the kind leads the sheet. Edit: it follows the name, as the board draws it.
  const kindPicker = (
    <SegmentedPicker
      value={draft.kind}
      onValueChange={(kind) => changeKind(kind as TransactionKind)}
      buttons={kindOptions(t).map((button) => ({
        ...button,
        disabled: isPlannedWithdrawal,
      }))}
    />
  );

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

          <ActionButton
            onPress={submit}
            disabled={
              !isBudgetLineDraftSubmittable(draft) ||
              (isSpreading && windowProblem !== null) ||
              mutation.isPending
            }
            loading={mutation.isPending}
          >
            {submitLabel}
          </ActionButton>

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

      {!isEditing && kindPicker}

      <AmountField
        key={generation}
        variant="hero"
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
        caption={
          editCaption ??
          (amountCaption === null
            ? undefined
            : t(`budgets.mutations.forecast.${amountCaption}`))
        }
      />

      <SheetTextField
        label={nameLabel}
        placeholder={t(`budgets.mutations.forecast.placeholders.${draft.kind}`)}
        value={draft.name}
        onChangeText={(name) => change({ name })}
        maxLength={NAME_MAX_LENGTH}
      />

      {isEditing && kindPicker}

      {!isEditing && (
        <View style={styles.when}>
          <SheetLabel>{t("budgets.mutations.forecast.when")}</SheetLabel>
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
      )}

      {isSpreading && (
        <SpreadFormSection
          cells={cells}
          mode={spreadMode}
          amount={draft.amount}
          currency={currency}
          minimumMonths={MINIMUM_SPREAD_MONTHS}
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

      {(accountRows.length > 0 || isEditing) && (
        <FormCard>
          {isEditing && (
            <FormRow
              label={t("budgets.mutations.forecast.frequency")}
              value={t(`vocabulary.recurrence.${draft.recurrence}`)}
              trailing={
                <MaterialCommunityIcons
                  name="lock-outline"
                  size={ICON_SIZE.md}
                  color={v2.ink3}
                  importantForAccessibility="no"
                />
              }
            />
          )}
          {accountRows}
        </FormCard>
      )}
      {isEditing && (
        <SheetCaption>
          {line?.templateLineId != null
            ? `${t("budgets.mutations.forecast.scopeOnly", { month: monthName })} ${t("budgets.mutations.forecast.scopeModel")}`
            : t("budgets.mutations.forecast.scopeOnly", { month: monthName })}
        </SheetCaption>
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
          {...(isSpreading && spreadShare !== null
            ? {
                ...impactBlockFor(
                  effect,
                  availableOfTitle(t, monthName),
                  t("budgets.mutations.forecast.spreadImpactNote", {
                    amount: formatAmount(spreadShare, currency),
                  }),
                ),
                accounts: [],
              }
            : isEditing
              ? {
                  ...effectBlockFor(t, effect, currency, draft.kind),
                  title: availableOfTitle(t, monthName),
                }
              : effectBlockFor(t, effect, currency, draft.kind))}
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
    </FormModal>
  );
}

const styles = StyleSheet.create({
  when: { gap: SPACING.sm },
  hint: { textAlign: "center" },
});

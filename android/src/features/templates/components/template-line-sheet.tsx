import {
  keptCounterpart,
  type SupportedCurrency,
  type TemplateLine,
  type TransactionKind,
  type TransactionRecurrence,
} from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Chip, Text, useTheme } from "react-native-paper";

import { kindOptions, recurrenceOptions } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { capitalizeFirst } from "@/core/ui/date-format";
import { hapticSuccess } from "@/core/ui/haptics";
import { AmountField } from "@/core/ui/amount-field";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormModal } from "@/core/ui/sheet";
import {
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import { assetChange } from "@/features/net-worth/account-link";
import { AccountField } from "@/features/net-worth/components/account-field";
import { ExpenseSuggestion } from "@/features/net-worth/components/expense-suggestion";
import {
  useAccountSelection,
  useCounterpartChoices,
} from "@/features/net-worth/use-account-selection";
import type { MonthLedger } from "@/features/budget-details/month-impact";
import {
  effectBlockFor,
  ImpactBlock,
  separatedAccountNote,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { useEffectContext } from "@/features/net-worth/use-effect-context";
import { useSavingsGoals } from "@/features/savings-goals/goals-queries";

import { PropagationChoice } from "./propagation-choice";
import {
  useBulkTemplateLines,
  useCreateTemplateLine,
  useTemplateLines,
  useUpdateTemplateLine,
} from "../template-queries";
import {
  followingMonthLine,
  propagationAvailableImpact,
  templateStartEffect,
} from "../template-vm";

const NAME_MAX_LENGTH = 100;

const KIND_ICONS = {
  expense: "arrow-up",
  income: "arrow-down",
  saving: "piggy-bank-outline",
} as const;

interface TemplateLineSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  templateId: string;
  currency: SupportedCurrency;
  /** The model's name, which the « Quand ? » captions speak of. */
  templateName: string;
  /** How many budgets an edit would reach — decides whether to ask. */
  propagationCount: number;
  /** The current month's name when its budget was built from this model. */
  propagationMonth?: string | null;
  /** That month as it stands, to show what the edit does to its disponible. */
  monthLedger?: MonthLedger | null;
  /** Absent when adding; the line being corrected otherwise. */
  line?: TemplateLine;
  /** `updatedBudgets` is how many budgets the save reached, 0 for the model alone. */
  onSaved: (outcome: { updatedBudgets: number }) => void;
}

/**
 * One forecast of the model.
 *
 * Editing an existing one can reach the budgets already generated from the
 * model, so it asks first, exactly as iOS does — and only when there is
 * something to reach. Adding never propagates: a new line joins the months to
 * come on their own generation, and pushing it into open budgets would write
 * into months the user has already arranged.
 */
export function TemplateLineSheet({
  isVisible,
  onDismiss,
  templateId,
  currency,
  templateName,
  propagationCount,
  propagationMonth = null,
  monthLedger = null,
  line,
  onSaved,
}: TemplateLineSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const goals = useSavingsGoals();
  const create = useCreateTemplateLine();
  const update = useUpdateTemplateLine();
  const bulk = useBulkTemplateLines();
  const [name, setName] = useState(line?.name ?? "");
  const [amount, setAmount] = useState<number | null>(line?.amount ?? null);
  const [kind, setKind] = useState<TransactionKind>(line?.kind ?? "expense");
  const [recurrence, setRecurrence] = useState<TransactionRecurrence>(
    line?.recurrence ?? "fixed",
  );
  const [savingsGoalId, setSavingsGoalId] = useState<string | null>(
    line?.savingsGoalId ?? null,
  );
  const [assetId, setAssetId] = useState<string | null>(line?.assetId ?? null);
  const [isPropagationVisible, setPropagationVisible] = useState(false);
  const [isBoth, setBoth] = useState(true);

  const isEditing = line !== undefined;
  const account = useAccountSelection(
    line?.accountId ?? null,
    !isEditing,
    null,
    assetId,
  );
  // The one asked last — starting either resets the other — so a failure
  // stays on screen once it lands. Keyed on `isPending` alone, a failed
  // "Appliquer" fell back to the untouched update and said nothing.
  const mutation = !isEditing
    ? create
    : bulk.isPending || bulk.isError
      ? bulk
      : update;
  const isSubmittable =
    name.trim().length > 0 &&
    amount !== null &&
    amount > 0 &&
    !mutation.isPending;
  // The backend guards the same way: only a saving carries a goal.
  const goalLink = kind === "saving" ? savingsGoalId : null;
  const templateLines = useTemplateLines(templateId).data;
  const sections = templateLines?.separatedAccounts;
  const effectContext = useEffectContext();
  // The model's own sections count too, so the flag off still keeps them out.
  const separatedIds = new Set([
    ...effectContext.separatedIds,
    ...(sections ?? []).map((section) => section.accountId),
  ]);
  const chosenAccount = account.isOffered
    ? account.account
    : (line?.accountId ?? null);
  const counterpart = useCounterpartChoices(kind, chosenAccount, assetId);
  const stored = line && {
    kind: line.kind,
    accountId: line.accountId ?? null,
    counterpartId: line.assetId ?? null,
  };
  const assetChanges = line
    ? assetChange(
        { kind: line.kind, assetId: line.assetId ?? null },
        {
          kind,
          assetId,
        },
      )
    : {};

  function keep(to: { kind: TransactionKind; accountId: string | null }) {
    setAssetId(
      keptCounterpart(counterpart.accounts, {
        from: { kind, counterpartId: assetId },
        to,
        stored: stored ?? null,
      }),
    );
  }

  function changeKind(next: TransactionKind) {
    setKind(next);
    keep({ kind: next, accountId: chosenAccount });
  }

  function changeAccount(id: string | null) {
    account.setAccount(id);
    keep({ kind, accountId: id });
  }

  function changeCounterpart(id: string | null) {
    setAssetId(id);
  }
  const startEffect =
    templateLines === undefined || amount === null || amount <= 0
      ? null
      : templateStartEffect(
          [
            ...templateLines.lines,
            ...(sections ?? []).flatMap((section) => section.lines),
          ],
          separatedIds,
          line ?? null,
          { kind, amount, accountId: chosenAccount },
        );
  const impact =
    line === undefined || monthLedger === null || amount === null
      ? null
      : propagationAvailableImpact(
          monthLedger,
          line.id,
          { amount, kind, accountId: chosenAccount, assetId },
          effectContext,
        );

  function dismiss() {
    setPropagationVisible(false);
    setBoth(true);
    create.reset();
    update.reset();
    bulk.reset();
    onDismiss();
  }

  function succeed(updatedBudgets = 0) {
    hapticSuccess();
    setPropagationVisible(false);
    onSaved({ updatedBudgets });
  }

  function submit() {
    if (!isSubmittable || amount === null) return;

    if (line === undefined) {
      create.mutate(
        {
          templateId,
          name: name.trim(),
          amount,
          kind,
          recurrence,
          description: "",
          savingsGoalId: goalLink,
          ...(assetId !== null ? { assetId } : {}),
          ...account.create,
        },
        { onSuccess: () => succeed() },
      );
      return;
    }
    if (propagationCount > 0) {
      setPropagationVisible(true);
      return;
    }
    saveTemplateOnly();
  }

  // Back to the form on failure, where the error sits under the save button
  // and the values stay as typed.
  const leaveDialogOnError = () => setPropagationVisible(false);

  function saveTemplateOnly() {
    if (line === undefined || amount === null) return;
    bulk.reset();
    update.mutate(
      {
        templateId,
        lineId: line.id,
        changes: {
          name: name.trim(),
          amount,
          kind,
          recurrence,
          savingsGoalId: goalLink,
          ...assetChanges,
          ...account.change,
        },
      },
      { onSuccess: () => succeed(), onError: leaveDialogOnError },
    );
  }

  function saveAndPropagate() {
    if (line === undefined || amount === null) return;
    update.reset();
    bulk.mutate(
      {
        templateId,
        operations: {
          create: [],
          delete: [],
          update: [
            {
              id: line.id,
              name: name.trim(),
              amount,
              kind,
              recurrence,
              savingsGoalId: goalLink,
              ...assetChanges,
              ...account.change,
            },
          ],
          propagateToBudgets: true,
        },
      },
      {
        onSuccess: (result) =>
          succeed(result.propagation?.affectedBudgetsCount ?? 0),
        onError: leaveDialogOnError,
      },
    );
  }

  const monthChoice = propagationMonth !== null;
  // Two of the step's sentences open with the month, which is written lower case elsewhere.
  const openingMonth =
    propagationMonth === null ? "" : capitalizeFirst(propagationMonth, locale);
  const changesFigure = line !== undefined && amount !== line.amount;
  // « passe à … » is false of a month whose copy was changed by hand (no
  // impact), and of an edit that leaves the amount alone.
  const saysAmounts = monthChoice && changesFigure && impact !== null;
  // The month's own figure: the model may have moved without it.
  const monthLine =
    line === undefined || monthLedger === null
      ? null
      : followingMonthLine(monthLedger, line.id);
  // The backend writes the current month and every one after it.
  const reachesLaterMonths = propagationCount > 1;

  return (
    <>
      <FormModal
        isVisible={isVisible && !isPropagationVisible}
        onDismiss={dismiss}
        isBusy={mutation.isPending}
        title={t(`templates.lines.${isEditing ? "editTitle" : "createTitle"}`)}
        footer={
          <>
            {mutation.isError && (
              <FieldError visible>{t("templates.lines.error")}</FieldError>
            )}

            <ActionButton
              onPress={submit}
              disabled={!isSubmittable}
              loading={mutation.isPending}
            >
              {t(`templates.lines.${isEditing ? "save" : "add"}`)}
            </ActionButton>
          </>
        }
      >
        <AmountField
          variant="hero"
          label={t("templates.lines.amount")}
          caption={
            changesFigure
              ? t("templates.lines.before", {
                  amount: formatAmount(line.amount, currency),
                })
              : undefined
          }
          amount={amount}
          currency={currency}
          onChange={setAmount}
        />

        <SheetTextField
          label={t("templates.form.name")}
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX_LENGTH}
        />

        <SegmentedPicker
          value={kind}
          onValueChange={changeKind}
          buttons={kindOptions(t).map((button) => ({
            ...button,
            icon: KIND_ICONS[button.value],
          }))}
        />

        <View style={styles.block}>
          <SheetLabel>{t("templates.lines.when")}</SheetLabel>
          <SegmentedPicker
            value={recurrence}
            onValueChange={setRecurrence}
            buttons={recurrenceOptions(t)}
          />
          <SheetCaption>
            {t(
              recurrence === "fixed"
                ? "templates.lines.whenFixed"
                : "templates.lines.whenOneOff",
              { name: templateName },
            )}
          </SheetCaption>
        </View>

        {account.isOffered && (
          <AccountField
            kind={kind}
            choices={account.choices}
            value={account.account}
            onChange={changeAccount}
          />
        )}

        {kind !== "income" && counterpart.isOffered && (
          <>
            <AccountField
              testID="counterpart-field"
              label={counterpart.label}
              choices={counterpart.choices}
              value={assetId}
              onChange={changeCounterpart}
            />
            <ExpenseSuggestion
              kind={kind}
              savingsGoalId={goalLink}
              amount={amount}
              counterpartId={assetId}
              currency={currency}
              onConvert={() => setKind("expense")}
            />
          </>
        )}

        {kind === "saving" && (goals.data ?? []).length > 0 && (
          <View style={styles.block}>
            <SheetLabel>{t("templates.lines.linkGoal")}</SheetLabel>
            <View style={styles.chips}>
              <Chip
                selected={savingsGoalId === null}
                onPress={() => setSavingsGoalId(null)}
              >
                {t("templates.lines.noGoal")}
              </Chip>
              {(goals.data ?? []).map((goal) => (
                <Chip
                  key={goal.id}
                  selected={savingsGoalId === goal.id}
                  onPress={() => setSavingsGoalId(goal.id)}
                >
                  {goal.name}
                </Chip>
              ))}
            </View>
          </View>
        )}

        {startEffect !== null && (
          <ImpactBlock
            title={t("templates.lines.startTitle")}
            tone="neutral"
            before={startEffect.before}
            after={startEffect.after}
            separatedNote={separatedAccountNote(
              t,
              chosenAccount !== null && separatedIds.has(chosenAccount)
                ? (effectContext.accountNames.get(chosenAccount) ??
                    sections?.find((s) => s.accountId === chosenAccount)
                      ?.accountName)
                : undefined,
              kind,
            )}
            currency={currency}
          />
        )}
      </FormModal>

      <FormModal
        isVisible={isVisible && isPropagationVisible}
        onDismiss={() => setPropagationVisible(false)}
        onBack={() => setPropagationVisible(false)}
        showsBackButton
        isBusy={mutation.isPending}
        title={
          monthChoice
            ? t("templates.lines.propagationTitleMonth", {
                month: propagationMonth,
              })
            : t("templates.lines.propagationTitle")
        }
        footer={
          <ActionButton
            onPress={isBoth ? saveAndPropagate : saveTemplateOnly}
            disabled={mutation.isPending}
            loading={mutation.isPending}
          >
            {t(`templates.lines.${isBoth ? "saveBoth" : "saveTemplateOnly"}`)}
          </ActionButton>
        }
      >
        <Text style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
          {monthChoice
            ? t("templates.lines.propagationIntro", {
                month: openingMonth,
                template: templateName,
                amount: amount === null ? "" : formatAmount(amount, currency),
              })
            : t("templates.lines.propagationBody", {
                count: propagationCount,
              })}
        </Text>

        <View style={styles.block}>
          <PropagationChoice
            title={
              monthChoice
                ? t("templates.lines.applyMonth", { month: propagationMonth })
                : t("templates.lines.apply")
            }
            description={
              saysAmounts
                ? t(
                    reachesLaterMonths
                      ? "templates.lines.becomesAll"
                      : "templates.lines.becomes",
                    {
                      name: name.trim(),
                      amount:
                        amount === null ? "" : formatAmount(amount, currency),
                      month: propagationMonth,
                    },
                  )
                : t("templates.lines.applyHint")
            }
            isSelected={isBoth}
            onPress={() => setBoth(true)}
          />
          <PropagationChoice
            title={t("templates.lines.templateOnly")}
            description={
              !saysAmounts || monthLine === null
                ? t("templates.lines.templateOnlyHint")
                : reachesLaterMonths
                  ? t("templates.lines.keepsAll", { month: openingMonth })
                  : t("templates.lines.keeps", {
                      month: openingMonth,
                      amount: formatAmount(monthLine.amount, currency),
                    })
            }
            isSelected={!isBoth}
            onPress={() => setBoth(false)}
          />
        </View>

        {isBoth && impact !== null && (
          <ImpactBlock
            {...effectBlockFor(t, impact, currency, kind)}
            currency={currency}
          />
        )}

        {monthChoice && (
          <SheetCaption>{t("templates.lines.propagationManual")}</SheetCaption>
        )}
        {mutation.isError && (
          <FieldError visible>{t("templates.lines.error")}</FieldError>
        )}
      </FormModal>
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACING.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs },
  intro: { fontSize: 15, lineHeight: 21 },
});

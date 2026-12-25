import {
  parseIsoDateLocal,
  periodIndex,
  type SavingsGoal,
  type SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Switch, Text, useTheme } from "react-native-paper";
import DateTimePicker from "@react-native-community/datetimepicker";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountField } from "@/core/ui/amount-field";
import { formatAmount } from "@/core/ui/amount-format";
import {
  capitalizeFirst,
  elidedKey,
  formatIsoDate,
  formatMonthName,
  toIsoDate,
} from "@/core/ui/date-format";
import { useRipple } from "@/core/ui/ripple";
import { SegmentedPicker } from "@/core/ui/segmented-picker";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { ICON_SIZE, SPACING } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";
import {
  availableOfTitle,
  ImpactBlock,
  impactBlockFor,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { useBudgetList } from "@/features/budgets/budget-queries";
import { currentBudgetPeriod } from "@/features/current-month/current-month-queries";

import {
  buildSavingsGoalCreate,
  buildSavingsGoalUpdate,
  canDecompose,
  creationContribution,
  decompositionWindow,
  emptySavingsGoalDraft,
  isSavingsGoalDraftSubmittable,
  missingBudgetRange,
  remainingToSave,
  savingsGoalDraftFrom,
  savingsGoalDraftHint,
  suggestedMonthly,
  targetDateBounds,
  usesManualMonthly,
  type SavingsGoalDraft,
} from "../goal-draft";
import { useAvailableAfterSaving } from "../goal-impact";
import { useCreateSavingsGoal, useUpdateSavingsGoal } from "../goals-queries";

const NAME_MAX_LENGTH = 100;

/** Which of the two optional dates the calendar is currently answering. */
type DateField = "startDate" | "targetDate";

interface GoalFormSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  /** Absent when creating; the goal being corrected otherwise. */
  goal?: SavingsGoal;
  /** A « Pour commencer » preset the name opens pre-filled with. */
  initialName?: string;
  onSaved: () => void;
}

/**
 * One sheet for setting a goal and for correcting one.
 *
 * The monthly amount is the only field that thinks for itself: with a target
 * and a date it pre-fills with what the target divides into, and the moment the
 * user types their own number the suggestion steps back. Editing never re-runs
 * the decomposition — the forecasts already exist, and regenerating them behind
 * the user's back is what the plan simulator is for.
 */
export function GoalFormSheet({
  isVisible,
  onDismiss,
  currency,
  payDayOfMonth,
  goal,
  initialName,
  onSaved,
}: GoalFormSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const create = useCreateSavingsGoal();
  const update = useUpdateSavingsGoal();
  const [draft, setDraft] = useState<SavingsGoalDraft>(() =>
    goal === undefined
      ? { ...emptySavingsGoalDraft(), name: initialName ?? "" }
      : savingsGoalDraftFrom(goal),
  );
  // Bumped on reset — the amount fields hold their own text, so clearing the
  // numbers behind them is not enough to clear what is on screen.
  const [generation, setGeneration] = useState(0);
  const [pickingDate, setPickingDate] = useState<DateField | null>(null);

  const isEditing = goal !== undefined;
  const mutation = isEditing ? update : create;
  const suggestion = suggestedMonthly(draft, payDayOfMonth);
  const isDecomposable = !isEditing && canDecompose(draft);
  const isManual = !isEditing && usesManualMonthly(draft);
  const deadlineBounds = targetDateBounds(goal?.targetDate ?? null);
  const isSubmittable = isSavingsGoalDraftSubmittable(draft, deadlineBounds);
  const hint = savingsGoalDraftHint(draft, deadlineBounds);
  const plan = decompositionWindow(draft, payDayOfMonth);
  const firstMonthName =
    plan === null
      ? ""
      : formatMonthName(plan.from.month, plan.from.year, locale);
  const thisMonth = currentBudgetPeriod(payDayOfMonth);
  const contribution = isEditing
    ? null
    : creationContribution(draft, payDayOfMonth);
  // The first forecast lands in this month only when nothing starts later.
  const impact = useAvailableAfterSaving(
    { ...thisMonth, hasBudget: true },
    draft.startDate === null ||
      (plan !== null && periodIndex(plan.from) === periodIndex(thisMonth))
      ? (contribution ?? 0)
      : 0,
  );
  const budgets = useBudgetList();
  const missing =
    plan === null || budgets.data === undefined
      ? null
      : missingBudgetRange(plan, budgets.data);

  function change(changes: Partial<SavingsGoalDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  function reset() {
    setDraft(
      goal === undefined ? emptySavingsGoalDraft() : savingsGoalDraftFrom(goal),
    );
    setGeneration((current) => current + 1);
    setPickingDate(null);
  }

  function dismiss() {
    reset();
    create.reset();
    update.reset();
    onDismiss();
  }

  function submit() {
    if (!isSubmittable) return;

    const onSuccess = () => {
      hapticSuccess();
      reset();
      onSaved();
    };

    if (goal === undefined) {
      create.mutate(buildSavingsGoalCreate(draft, payDayOfMonth), {
        onSuccess,
      });
      return;
    }
    update.mutate(
      { goalId: goal.id, changes: buildSavingsGoalUpdate(draft, goal) },
      { onSuccess },
    );
  }

  return (
    <>
      <FormModal
        isVisible={isVisible}
        onDismiss={dismiss}
        isBusy={mutation.isPending}
        title={t(`goals.form.${isEditing ? "editTitle" : "createTitle"}`)}
        // The longest form in the app — name, two amounts, two dates, a toggle
        // and a monthly amount. Scrolled with the body, its own button would sit
        // a screen and a half below the first field.
        footer={
          <>
            {mutation.isError && (
              <FieldError visible>{t("goals.form.saveError")}</FieldError>
            )}

            <ActionButton
              onPress={submit}
              disabled={!isSubmittable || mutation.isPending}
              loading={mutation.isPending}
            >
              {t(`goals.form.${isEditing ? "save" : "create"}`)}
            </ActionButton>

            {hint !== null && (
              <Text
                variant="labelMedium"
                style={[styles.hint, { color: theme.colors.onSurfaceVariant }]}
              >
                {t(`goals.form.validation.${hint}`)}
              </Text>
            )}
          </>
        }
      >
        <AmountField
          key={`target-${generation}`}
          variant="hero"
          label={t("goals.form.target")}
          caption={t("goals.form.targetCaption")}
          amount={draft.targetAmount}
          currency={currency}
          onChange={(targetAmount) => change({ targetAmount })}
        />

        <SheetTextField
          label={t("goals.form.name")}
          placeholder={t("goals.form.namePlaceholder")}
          value={draft.name}
          onChangeText={(name) => change({ name })}
          maxLength={NAME_MAX_LENGTH}
        />

        <FormCard>
          <DateRow
            label={t("goals.form.deadline")}
            value={draft.targetDate}
            emptyHint={t("goals.form.deadlineHint")}
            locale={locale}
            onPress={() => setPickingDate("targetDate")}
            onClear={() => change({ targetDate: null })}
          />
          <AmountField
            key={`initial-${generation}`}
            variant="inline"
            label={t("goals.form.initial")}
            amount={draft.initialAmount}
            currency={currency}
            onChange={(initialAmount) => change({ initialAmount })}
          />
          <DateRow
            label={t("goals.form.start")}
            value={draft.startDate}
            emptyHint={t("goals.form.startHint")}
            locale={locale}
            onPress={() => setPickingDate("startDate")}
            onClear={() => change({ startDate: null })}
          />
        </FormCard>

        {isDecomposable && (
          <View style={styles.block}>
            <FormCard>
              <FormRow
                label={t("goals.form.decompose")}
                trailing={
                  <Switch
                    value={draft.isDecomposed}
                    onValueChange={(isDecomposed) => change({ isDecomposed })}
                    accessibilityLabel={t("goals.form.decompose")}
                  />
                }
              />
              {draft.isDecomposed && (
                <AmountField
                  key={`monthly-${generation}-${suggestion}`}
                  variant="inline"
                  label={t("goals.form.monthly")}
                  amount={draft.monthlyOverride ?? suggestion}
                  currency={currency}
                  onChange={(monthlyOverride) =>
                    change({
                      monthlyOverride:
                        monthlyOverride === suggestion ? null : monthlyOverride,
                    })
                  }
                />
              )}
            </FormCard>
            <SheetCaption>
              {!draft.isDecomposed
                ? t("goals.form.decomposeHint")
                : suggestion === null || plan === null
                  ? t("goals.form.monthlyHint")
                  : t(elidedKey("goals.form.suggestion", firstMonthName), {
                      target: formatAmount(remainingToSave(draft), currency),
                      count: plan.count,
                      // Past a year the month names repeat: « de décembre à décembre ».
                      from:
                        plan.count > 12
                          ? `${firstMonthName} ${plan.from.year}`
                          : firstMonthName,
                      to: `${formatMonthName(plan.to.month, plan.to.year, locale)}${
                        plan.count > 12 ? ` ${plan.to.year}` : ""
                      }`,
                    })}
            </SheetCaption>
          </View>
        )}

        {isManual && (
          <View style={styles.block}>
            <FormCard>
              <AmountField
                key={`manual-${generation}`}
                variant="inline"
                label={t("goals.form.monthlyOptional")}
                amount={draft.monthlyOverride}
                currency={currency}
                onChange={(monthlyOverride) => change({ monthlyOverride })}
              />
            </FormCard>
            <SheetCaption>
              {draft.targetDate === null
                ? t("goals.form.monthlyNoDeadline")
                : t("goals.form.monthlyUntilDeadline")}
            </SheetCaption>
          </View>
        )}

        {contribution !== null &&
          contribution > 0 &&
          impact !== null &&
          impact.tone !== "neutral" && (
            <ImpactBlock
              {...impactBlockFor(
                impact,
                availableOfTitle(
                  t,
                  formatMonthName(thisMonth.month, thisMonth.year, locale),
                ),
                missing === null
                  ? undefined
                  : t("goals.form.impactNote", {
                      count: missing.count,
                      from: capitalizeFirst(
                        formatMonthName(
                          missing.first.month,
                          missing.first.year,
                          locale,
                        ),
                        locale,
                      ),
                      to: formatMonthName(
                        missing.last.month,
                        missing.last.year,
                        locale,
                      ),
                    }),
              )}
              currency={currency}
            />
          )}

        {isEditing && (
          <SegmentedPicker
            value={draft.status}
            onValueChange={(status) => change({ status })}
            buttons={(["ACTIVE", "PAUSED", "COMPLETED"] as const).map(
              (value) => ({ value, label: t(`goals.status.${value}`) }),
            )}
          />
        )}
      </FormModal>

      {/* Android's own dialog, not a full-page calendar: mounting this renders
          nothing and asks the platform to present its picker. */}
      {pickingDate !== null && (
        <DateTimePicker
          value={
            draft[pickingDate] !== null
              ? parseIsoDateLocal(draft[pickingDate])
              : new Date()
          }
          mode="date"
          // The range the request schema accepts, so the calendar cannot
          // offer a deadline the save would then refuse.
          minimumDate={
            pickingDate === "targetDate"
              ? parseIsoDateLocal(deadlineBounds.earliest)
              : undefined
          }
          maximumDate={
            pickingDate === "targetDate"
              ? parseIsoDateLocal(deadlineBounds.latest)
              : undefined
          }
          onChange={(event, date) => {
            const field = pickingDate;
            setPickingDate(null);
            if (event.type !== "set" || date === undefined) return;
            change({ [field]: toIsoDate(date) });
          }}
        />
      )}
    </>
  );
}

function DateRow({
  label,
  value,
  emptyHint,
  locale,
  onPress,
  onClear,
}: {
  label: string;
  value: string | null;
  emptyHint: string;
  locale: string;
  onPress: () => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const ripple = useRipple();

  return (
    <FormRow
      label={label}
      value={value === null ? emptyHint : formatIsoDate(value, locale)}
      hasChevron
      onPress={onPress}
      accessibilityLabel={`${label}, ${
        value === null ? emptyHint : formatIsoDate(value, locale)
      }`}
      accessibilityActions={
        value === null
          ? undefined
          : [{ name: "clear", label: `${t("common.clear")} ${label}` }]
      }
      onAccessibilityAction={onClear}
      trailing={
        value !== null && (
          <Pressable
            onPress={onClear}
            android_ripple={ripple}
            accessibilityRole="button"
            accessibilityLabel={`${t("common.clear")} ${label}`}
            hitSlop={SPACING.md}
          >
            <MaterialCommunityIcons
              name="close-circle"
              size={ICON_SIZE.md}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACING.xs },
  hint: { textAlign: "center" },
});

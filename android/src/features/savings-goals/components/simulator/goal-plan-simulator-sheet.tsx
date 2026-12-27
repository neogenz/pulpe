import type {
  SavingsGoalProgress,
  SavingsPlanSimulatedMonth,
  SupportedCurrency,
} from "pulpe-shared";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  currentPlanMovement,
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
} from "pulpe-shared";
import { Text, useTheme } from "react-native-paper";

import { hapticSelection, hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { AmountSlider } from "@/core/ui/amount-slider";
import { ChoiceChip } from "@/core/ui/choice-chip";
import { InfoBanner } from "@/core/ui/info-banner";
import { FormCard, FormRow, SheetLabel } from "@/core/ui/sheet-parts";
import {
  availableOfTitle,
  ImpactBlock,
  impactBlockFor,
} from "@/features/budget-details/components/impact-confirm-sheet";
import {
  BRAND_TYPE,
  LEGEND_LABEL,
  SHEET_VERDICT,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";
import { AmountField } from "@/core/ui/amount-field";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import {
  elidedKey,
  formatMonthLabel,
  formatMonthName,
} from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";

import { useAvailableAfterSaving } from "../../goal-impact";
import { useApplySavingsGoalPlan } from "../../goals-queries";
import {
  amountScale,
  availableStep,
  buildPlanApply,
  isEditablePlanMonth,
  monthKey,
  planChanges,
  planVerdict,
  readRecap,
  redistributedOverrides,
  simulatePlan,
  simulatedBalances,
  uniformAmount,
  type PlanOverrides,
} from "../../plan-simulator";
import { GoalPlanApplyRecap } from "./goal-plan-apply-recap";
import { PlanChart } from "./plan-chart";

interface GoalPlanSimulatorSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  goalId: string;
  goalName: string;
  progress: SavingsGoalProgress;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  onApplied: () => void;
}

/**
 * What a different monthly effort would give, before committing to it.
 *
 * The whole simulation runs locally so the verdict answers under the finger —
 * the server stays authoritative and recomputes the progression on apply. Only
 * months that can still move are editable: a past cycle, a fully checked month
 * and a month whose withdrawal is already under way keep their amount and still
 * count towards the total.
 */
export function GoalPlanSimulatorSheet({
  isVisible,
  onDismiss,
  goalId,
  goalName,
  progress,
  currency,
  payDayOfMonth,
  onApplied,
}: GoalPlanSimulatorSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const apply = useApplySavingsGoalPlan();
  // The months typed one by one keep their amount when the rest is spread.
  const [typed, setTyped] = useState<PlanOverrides>({});
  const [spread, setSpread] = useState<PlanOverrides>({});
  // Bumped whenever the whole plan is rewritten at once, to re-seed the fields:
  // their text is local state, so they would otherwise keep the typed value.
  const [generation, setGeneration] = useState(0);
  const [isRecapVisible, setRecapVisible] = useState(false);

  const simulation = useMemo(
    () => simulatePlan(progress.months, progress, { ...spread, ...typed }),
    [progress, spread, typed],
  );
  const redistribution = useMemo(
    () => redistributedOverrides(progress.months, progress, typed),
    [progress, typed],
  );
  const changes = useMemo(() => planChanges(simulation), [simulation]);
  const editableMonths = simulation.months.filter(isEditablePlanMonth);
  const verdict = planVerdict(simulation);
  const deadline =
    progress.targetDate === null
      ? null
      : getBudgetPeriodForDate(
          parseIsoDateLocal(progress.targetDate),
          payDayOfMonth,
        );
  const isEarly =
    verdict.kind === "attained" &&
    deadline !== null &&
    periodIndex(verdict) < periodIndex(deadline);
  const verdictText =
    verdict.kind === "attained"
      ? t(`goals.simulator.verdict.${isEarly ? "attainedEarly" : "attained"}`, {
          period: `${formatMonthName(verdict.month, verdict.year, locale)} ${verdict.year}`,
        })
      : t(`goals.simulator.verdict.${verdict.kind}`, {
          amount: formatCurrency(verdict.amount, currency),
        });

  const uniform = uniformAmount(simulation.months);
  // The range follows the plan the sheet opened with, not the amount being
  // dragged: a thumb that moves its own rail never settles.
  const scale = useMemo(
    () =>
      amountScale(
        progress.months,
        progress,
        uniformAmount(simulatePlan(progress.months, progress, {}).months),
      ),
    [progress],
  );
  const firstMonth = editableMonths[0];
  const lastMonth = editableMonths.at(-1);
  const firstMonthName =
    firstMonth === undefined
      ? ""
      : formatMonthName(firstMonth.month, firstMonth.year, locale);
  // A frozen month inside the range does not take the amount: it is not named.
  const isUnbroken =
    firstMonth !== undefined &&
    lastMonth !== undefined &&
    editableMonths.length > 1 &&
    periodIndex(lastMonth) - periodIndex(firstMonth) + 1 ===
      editableMonths.length;
  const firstChange = changes.find((month) => availableStep(month) !== 0);
  const lastChange = changes.at(-1);
  const increase = firstChange === undefined ? 0 : availableStep(firstChange);
  const impact = useAvailableAfterSaving(
    {
      month: firstChange?.month ?? 1,
      year: firstChange?.year ?? 0,
      hasBudget: firstChange?.hasBudget === true,
    },
    increase,
  );

  function rewrite(next: PlanOverrides) {
    setTyped({});
    setSpread(next);
    setGeneration((current) => current + 1);
    hapticSelection();
  }

  function setUniformAmount(amount: number) {
    if (editableMonths.every((month) => month.simulatedAmount === amount))
      return;
    rewrite(
      Object.fromEntries(
        editableMonths.map((month) => [monthKey(month), amount]),
      ),
    );
  }

  /** A month emptied, or put back to what the plan holds, is not a typed one: the rest spreads over it. */
  function typeMonth(month: SavingsPlanSimulatedMonth, amount: number | null) {
    const key = monthKey(month);
    const planned = spread[key] ?? currentPlanMovement(month);
    setTyped(({ [key]: _, ...others }) =>
      amount === null || amount === planned
        ? others
        : { ...others, [key]: amount },
    );
  }

  function redistribute() {
    if (redistribution === null) return;
    setSpread(redistribution.overrides);
    setGeneration((current) => current + 1);
    hapticSelection();
  }

  function dismiss() {
    setTyped({});
    setSpread({});
    setGeneration((current) => current + 1);
    setRecapVisible(false);
    apply.reset();
    onDismiss();
  }

  function confirm() {
    const plan = buildPlanApply(changes);
    if (plan === null) return;
    apply.mutate(
      { goalId, plan },
      {
        onSuccess: () => {
          hapticSuccess();
          setTyped({});
          setSpread({});
          setGeneration((current) => current + 1);
          setRecapVisible(false);
          onApplied();
        },
      },
    );
  }

  return (
    <>
      <FormModal
        isVisible={isVisible && !isRecapVisible}
        onDismiss={dismiss}
        title={t("goals.simulator.title")}
        // One amount field per editable month: a year-long plan is twelve of
        // them, and the count on the button is the feedback the user is typing
        // against — both have to stay in sight.
        footer={
          <ActionButton
            onPress={() => setRecapVisible(true)}
            disabled={changes.length === 0}
          >
            {t("goals.simulator.apply", { count: changes.length })}
          </ActionButton>
        }
      >
        <InfoBanner>{t("goals.simulator.notice")}</InfoBanner>

        {simulation.months.length > 1 && (
          <PlanChart
            months={simulatedBalances(simulation)}
            target={progress.targetAmount}
            attained={simulation.attainedPeriod}
            currency={currency}
          />
        )}

        <Text style={SHEET_VERDICT}>{verdictText}</Text>

        {firstMonth === undefined || lastMonth === undefined ? (
          <Text
            variant="bodyMedium"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("goals.simulator.noEditableMonth")}
          </Text>
        ) : (
          <>
            <View style={styles.pace}>
              <Text
                style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
              >
                {isUnbroken
                  ? t(elidedKey("goals.simulator.eachMonth", firstMonthName), {
                      from: firstMonthName,
                      to: formatMonthName(
                        lastMonth.month,
                        lastMonth.year,
                        locale,
                      ),
                    })
                  : t("goals.simulator.eachMonthPlain")}
              </Text>
              {uniform === null ? (
                <Text variant="titleLarge">{t("goals.simulator.varied")}</Text>
              ) : (
                <View style={styles.figure}>
                  <Text style={[BRAND_TYPE.paceFigure, TABULAR_DIGITS]}>
                    {formatAmount(uniform, currency)}
                  </Text>
                  <Text
                    style={[
                      BRAND_TYPE.entryCurrency,
                      { color: theme.colors.onSurfaceVariant },
                    ]}
                  >
                    {currency}
                  </Text>
                </View>
              )}
            </View>

            {scale !== null && (
              <>
                <AmountSlider
                  value={uniform ?? firstMonth.simulatedAmount}
                  max={scale.max}
                  step={scale.step}
                  // One step from 333.34 lands on a whole amount.
                  onChange={(amount) => setUniformAmount(Math.round(amount))}
                  accessibilityLabel={t("goals.simulator.amountAccessibility")}
                  valueText={
                    uniform === null
                      ? t("goals.simulator.varied")
                      : formatCurrency(uniform, currency)
                  }
                />
                <View style={styles.chips}>
                  {scale.chips.map((chip) => (
                    <ChoiceChip
                      key={chip.amount}
                      label={formatAmount(chip.amount, currency)}
                      detail={
                        chip.isRequired
                          ? t("goals.simulator.required")
                          : undefined
                      }
                      isSelected={chip.amount === uniform}
                      onPress={() => setUniformAmount(chip.amount)}
                    />
                  ))}
                </View>
              </>
            )}

            {firstChange !== undefined &&
              lastChange !== undefined &&
              impact !== null &&
              impact.tone !== "neutral" && (
                <ImpactBlock
                  {...impactBlockFor(
                    impact,
                    availableOfTitle(
                      t,
                      formatMonthName(
                        firstChange.month,
                        firstChange.year,
                        locale,
                      ),
                    ),
                    increase > 0 &&
                      readRecap(changes, progress, simulation.attainedPeriod)
                        .isSameEffect
                      ? t("goals.simulator.thenEach", {
                          amount: formatAmount(increase, currency),
                          last: formatMonthName(
                            lastChange.month,
                            lastChange.year,
                            locale,
                          ),
                        })
                      : undefined,
                  )}
                  currency={currency}
                />
              )}

            <View style={styles.actions}>
              {redistribution !== null && (
                <ActionButton
                  variant="secondary"
                  size="small"
                  onPress={redistribute}
                >
                  {t("goals.simulator.redistribute", {
                    amount: formatAmount(redistribution.perMonth, currency),
                  })}
                </ActionButton>
              )}
              {changes.length > 0 && (
                <ActionButton
                  variant="text"
                  size="small"
                  onPress={() => rewrite({})}
                >
                  {t("goals.simulator.reset")}
                </ActionButton>
              )}
            </View>

            <SheetLabel>{t("goals.simulator.byMonth")}</SheetLabel>
            <FormCard>
              {simulation.months.map((month) => (
                <MonthRow
                  key={`${monthKey(month)}-${generation}`}
                  month={month}
                  currency={currency}
                  onChange={(amount) => typeMonth(month, amount)}
                />
              ))}
            </FormCard>
          </>
        )}
      </FormModal>

      <GoalPlanApplyRecap
        isVisible={isVisible && isRecapVisible}
        onDismiss={() => setRecapVisible(false)}
        changes={changes}
        goalName={goalName}
        progress={progress}
        attained={simulation.attainedPeriod}
        currency={currency}
        payDayOfMonth={payDayOfMonth}
        isApplying={apply.isPending}
        hasFailed={apply.isError}
        onConfirm={confirm}
      />
    </>
  );
}

function MonthRow({
  month,
  currency,
  onChange,
}: {
  month: SavingsPlanSimulatedMonth;
  currency: SupportedCurrency;
  onChange: (amount: number | null) => void;
}) {
  const { locale, t } = useTranslation();
  const label = formatMonthLabel(month.month, month.year, locale);

  if (!isEditablePlanMonth(month)) {
    return (
      <FormRow
        label={label}
        caption={t(
          `goals.simulator.${month.isLocked ? "alreadyClosed" : "notEditable"}`,
        )}
        trailing={
          <Text style={[BRAND_TYPE.rowAmount, TABULAR_DIGITS]}>
            {formatAmount(month.simulatedAmount, currency)}
          </Text>
        }
      />
    );
  }

  return (
    <AmountField
      variant="inline"
      label={
        month.isProvisionable === true
          ? `${label} · ${t("goals.simulator.toCreate")}`
          : label
      }
      amount={month.simulatedAmount}
      // Emptied, the month is back to the plan's amount: not to zero.
      placeholder={formatAmount(month.simulatedAmount, currency)}
      currency={currency}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  pace: { gap: SPACING.xxs },
  figure: { flexDirection: "row", alignItems: "baseline", gap: SPACING.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});

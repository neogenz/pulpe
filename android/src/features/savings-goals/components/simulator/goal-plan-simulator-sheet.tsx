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
  parseIsoDate,
} from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";

import { useAvailableAfterSaving } from "../../goal-impact";
import { useApplySavingsGoalPlan } from "../../goals-queries";
import {
  amountScale,
  buildPlanApply,
  isEditablePlanMonth,
  monthKey,
  planChanges,
  planVerdict,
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
  const [overrides, setOverrides] = useState<PlanOverrides>({});
  // Bumped whenever the whole plan is rewritten at once, to re-seed the fields:
  // their text is local state, so they would otherwise keep the typed value.
  const [generation, setGeneration] = useState(0);
  const [isRecapVisible, setRecapVisible] = useState(false);

  const simulation = useMemo(
    () => simulatePlan(progress.months, progress, overrides),
    [progress, overrides],
  );
  const changes = useMemo(() => planChanges(simulation), [simulation]);
  const editableMonths = simulation.months.filter(isEditablePlanMonth);
  const verdict = planVerdict(simulation);
  const deadline =
    progress.targetDate === null
      ? null
      : getBudgetPeriodForDate(
          parseIsoDate(progress.targetDate),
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
  const increases = editableMonths.map(
    (month) => month.simulatedAmount - currentPlanMovement(month),
  );
  const increase = increases[0] ?? 0;
  const impact = useAvailableAfterSaving(
    {
      month: firstMonth?.month ?? 1,
      year: firstMonth?.year ?? 0,
      hasBudget: firstMonth?.hasBudget === true,
    },
    increase,
  );

  function rewrite(next: PlanOverrides) {
    setOverrides(next);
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

  function redistribute() {
    const next = redistributedOverrides(progress.months, progress);
    if (next !== null) rewrite(next);
  }

  function dismiss() {
    setOverrides({});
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
          setOverrides({});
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

        <View style={styles.verdict}>
          <Text style={SHEET_VERDICT}>{verdictText}</Text>
          <Text
            style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("goals.simulator.total", {
              amount: formatCurrency(simulation.simulatedFinal, currency),
            })}
          </Text>
        </View>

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
                {t(elidedKey("goals.simulator.eachMonth", firstMonthName), {
                  from: firstMonthName,
                  to: formatMonthName(lastMonth.month, lastMonth.year, locale),
                })}
              </Text>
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
            </View>

            {scale !== null && (
              <>
                <AmountSlider
                  value={uniform}
                  max={scale.max}
                  step={scale.step}
                  onChange={setUniformAmount}
                  accessibilityLabel={t("goals.simulator.amountAccessibility")}
                  valueText={formatCurrency(uniform, currency)}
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

            {impact !== null && impact.tone !== "neutral" && (
              <ImpactBlock
                {...impactBlockFor(
                  impact,
                  availableOfTitle(t, firstMonthName),
                  editableMonths.length > 1 &&
                    increase > 0 &&
                    increases.every((each) => each === increase)
                    ? t("goals.simulator.thenEach", {
                        amount: formatAmount(increase, currency),
                        last: formatMonthName(
                          lastMonth.month,
                          lastMonth.year,
                          locale,
                        ),
                      })
                    : undefined,
                )}
                currency={currency}
              />
            )}

            <View style={styles.actions}>
              <ActionButton
                variant="secondary"
                size="small"
                onPress={redistribute}
              >
                {t("goals.simulator.redistribute")}
              </ActionButton>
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
                  onChange={(amount) => {
                    if (amount === null) return;
                    setOverrides((current) => ({
                      ...current,
                      [monthKey(month)]: amount,
                    }));
                  }}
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
        currency={currency}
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
      currency={currency}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  verdict: { gap: SPACING.xxs },
  pace: { gap: SPACING.xxs },
  figure: { flexDirection: "row", alignItems: "baseline", gap: SPACING.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});

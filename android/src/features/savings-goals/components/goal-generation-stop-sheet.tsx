import {
  periodIndex,
  type SavingsGoalFutureLine,
  type SavingsGoalStatus,
  type SupportedCurrency,
} from "pulpe-shared";
import { StyleSheet } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { elidedKey, formatMonthName } from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";
import { FormCard, FormRow } from "@/core/ui/sheet-parts";
import { BRAND_TYPE, TABULAR_DIGITS } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";

import {
  ImpactBlock,
  impactBlockFor,
} from "@/features/budget-details/components/impact-confirm-sheet";

import { useAvailableAfterSaving } from "../goal-impact";
import { futureLineRuns } from "../goal-presentation";
import { useStopSavingsGoalGeneration } from "../goals-queries";

interface GoalGenerationStopSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  goalId: string;
  goalName: string;
  /** What is already put aside: neither decision touches it. */
  savedAmount: number;
  status: SavingsGoalStatus;
  lines: SavingsGoalFutureLine[];
  currency: SupportedCurrency;
  onApplied: () => void;
}

/**
 * A goal that has stopped still holds savings forecasts on months to come. This
 * asks what becomes of them — kept but unlinked, or taken out — and never
 * decides on its own.
 *
 * Freezing also marks each forecast as manually adjusted: without that, the
 * next propagation from the Mois Type would link it straight back to the goal
 * the user just detached it from.
 */
export function GoalGenerationStopSheet({
  isVisible,
  onDismiss,
  goalId,
  goalName,
  savedAmount,
  status,
  lines,
  currency,
  onApplied,
}: GoalGenerationStopSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const stop = useStopSavingsGoalGeneration();

  const first = lines.reduce<SavingsGoalFutureLine | undefined>(
    (earliest, line) =>
      earliest === undefined || periodIndex(line) < periodIndex(earliest)
        ? line
        : earliest,
    undefined,
  );
  const firstMonthName =
    first === undefined ? "" : formatMonthName(first.month, first.year, locale);
  const impact = useAvailableAfterSaving(
    {
      month: first?.month ?? 1,
      year: first?.year ?? 0,
      hasBudget: first !== undefined,
    },
    -lines
      .filter((line) => line.month === first?.month && line.year === first.year)
      .reduce((sum, line) => sum + line.amount, 0),
  );
  const total = lines.reduce((sum, line) => sum + line.amount, 0);

  function dismiss() {
    stop.reset();
    onDismiss();
  }

  function apply(mode: "freeze" | "remove") {
    if (lines.length === 0) return;
    stop.mutate(
      {
        goalId,
        decision: {
          mode,
          budgetLineIds: lines.map((line) => line.budgetLineId),
        },
      },
      {
        onSuccess: () => {
          hapticSuccess();
          onApplied();
        },
      },
    );
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={dismiss}
      isBusy={stop.isPending}
      title={t(
        `goals.stop.${status === "PAUSED" ? "pausedTitle" : "completedTitle"}`,
      )}
      // The two decisions are the point of the sheet, so they stay put while
      // the months they apply to scroll behind them — a goal paused in January
      // lists eleven of them.
      footer={
        <>
          {stop.isError && (
            <FieldError visible>{t("goals.stop.error")}</FieldError>
          )}

          <ActionButton
            onPress={() => apply("freeze")}
            disabled={stop.isPending}
            loading={stop.isPending}
          >
            {t("goals.stop.freeze")}
          </ActionButton>
          <ActionButton
            variant="secondary"
            onPress={() => apply("remove")}
            disabled={stop.isPending}
            accessibilityHint={t("goals.stop.removeAccessibility")}
          >
            {t("goals.stop.remove")}
          </ActionButton>
          <ActionButton
            variant="text"
            onPress={dismiss}
            disabled={stop.isPending}
          >
            {t("goals.stop.cancel")}
          </ActionButton>
        </>
      }
    >
      <Text style={[styles.intro, { color: theme.colors.onSurface }]}>
        {t(
          `goals.stop.${status === "PAUSED" ? "pausedIntro" : "completedIntro"}`,
          { name: goalName, count: lines.length },
        )}
      </Text>

      <FormCard>
        {futureLineRuns(lines, { t, locale, currency }).map((run) => (
          <FormRow
            key={run.title}
            isBold
            label={run.title}
            caption={
              run.count === 1
                ? undefined
                : run.monthly === null
                  ? t("goals.stop.runMixed", { count: run.count })
                  : t("goals.stop.run", {
                      count: run.count,
                      amount: formatAmount(run.monthly, currency),
                    })
            }
            trailing={
              <Text style={[BRAND_TYPE.rowAmount, TABULAR_DIGITS]}>
                {formatAmount(run.total, currency)}
              </Text>
            }
          />
        ))}
        <FormRow
          isBold
          label={t("goals.stop.total")}
          trailing={
            <Text style={[BRAND_TYPE.rowAmount, TABULAR_DIGITS]}>
              {formatAmount(total, currency)}
            </Text>
          }
        />
      </FormCard>

      {impact !== null && impact.tone !== "neutral" && (
        <ImpactBlock
          {...impactBlockFor(
            impact,
            t(elidedKey("goals.stop.impactTitle", firstMonthName), {
              month: firstMonthName,
            }),
            [
              t("goals.stop.keepNote"),
              ...(savedAmount > 0
                ? [
                    t("goals.stop.savedNote", {
                      amount: formatAmount(savedAmount, currency),
                    }),
                  ]
                : []),
            ].join(" "),
          )}
          currency={currency}
        />
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 24 },
});

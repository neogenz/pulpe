import type {
  SavingsGoalFutureLine,
  SavingsGoalStatus,
  SupportedCurrency,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { hapticSuccess } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import { formatMonthLabel } from "@/core/ui/date-format";
import { FormModal } from "@/core/ui/sheet";
import { FormCard, FormRow, SheetCaption } from "@/core/ui/sheet-parts";
import { BRAND_TYPE, SPACING, TABULAR_DIGITS } from "@/core/ui/theme";
import { FieldError } from "@/core/ui/field-error";

import { useStopSavingsGoalGeneration } from "../goals-queries";

interface GoalGenerationStopSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  goalId: string;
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
  status,
  lines,
  currency,
  onApplied,
}: GoalGenerationStopSheetProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const stop = useStopSavingsGoalGeneration();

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
        {t("goals.stop.intro", { count: lines.length })}
      </Text>

      <FormCard>
        {lines.map((line) => (
          <FormRow
            key={line.budgetLineId}
            isBold
            label={formatMonthLabel(line.month, line.year, locale)}
            trailing={
              <Text style={[BRAND_TYPE.rowAmount, TABULAR_DIGITS]}>
                {formatAmount(line.amount, currency)}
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

      <View style={styles.hints}>
        <SheetCaption>{t("goals.stop.freezeHint")}</SheetCaption>
        <SheetCaption>{t("goals.stop.removeHint")}</SheetCaption>
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 24 },
  hints: { gap: SPACING.xs },
});

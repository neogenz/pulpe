import type {
  BudgetPeriod,
  SavingsGoalProgress,
  SavingsPlanSimulatedMonth,
  SupportedCurrency,
} from "pulpe-shared";
import {
  currentPlanMovement,
  getBudgetPeriodForDate,
  periodIndex,
} from "pulpe-shared";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount } from "@/core/ui/amount-format";
import {
  capitalizeFirst,
  formatMonthLabel,
  formatMonthName,
} from "@/core/ui/date-format";
import { FieldError } from "@/core/ui/field-error";
import { InfoBanner } from "@/core/ui/info-banner";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  availableOfTitle,
  ImpactBlock,
  impactBlockFor,
} from "@/features/budget-details/components/impact-confirm-sheet";
import { FormModal } from "@/core/ui/sheet";
import { FormCard, FormRow, SheetLabel } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";

import { useAvailableAfterSaving } from "../../goal-impact";
import { availableStep, readRecap } from "../../plan-simulator";

interface GoalPlanApplyRecapProps {
  isVisible: boolean;
  onDismiss: () => void;
  changes: SavingsPlanSimulatedMonth[];
  goalName: string;
  progress: Pick<SavingsGoalProgress, "targetDate" | "months">;
  /** The month the plan reaches the target in. */
  attained?: BudgetPeriod | null;
  currency: SupportedCurrency;
  payDayOfMonth: number | null;
  isApplying: boolean;
  hasFailed: boolean;
  onConfirm: () => void;
}

/**
 * The exact write, month by month, before it happens. Applying a plan rewrites
 * forecasts inside budgets the user may be counting on, so the amounts that
 * move are named — not summarised.
 */
export function GoalPlanApplyRecap({
  isVisible,
  onDismiss,
  changes,
  goalName,
  progress,
  attained = null,
  currency,
  payDayOfMonth,
  isApplying,
  hasFailed,
  onConfirm,
}: GoalPlanApplyRecapProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { locale, t } = useTranslation();
  const reading = readRecap(changes, progress, attained);
  const first = changes.find((month) => availableStep(month) !== 0);
  const impact = useAvailableAfterSaving(
    {
      month: first?.month ?? 1,
      year: first?.year ?? 0,
      hasBudget: first?.hasBudget === true,
    },
    first === undefined ? 0 : availableStep(first),
  );
  const created = reading.created;
  const lastMonth = changes.at(-1);
  const current = getBudgetPeriodForDate(new Date(), payDayOfMonth);
  const notes = [
    reading.isSameEffect && lastMonth !== undefined
      ? t("goals.recap.sameEffect", {
          last: formatMonthName(lastMonth.month, lastMonth.year, locale),
        })
      : null,
    changes.some((month) => periodIndex(month) === periodIndex(current))
      ? null
      : t("goals.recap.currentUntouched", {
          month: capitalizeFirst(
            formatMonthName(current.month, current.year, locale),
            locale,
          ),
        }),
  ].filter((note) => note !== null);

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      // A step over the simulator, as the board draws it: back, not out.
      onBack={onDismiss}
      showsBackButton
      isBusy={isApplying}
      title={t("goals.recap.title")}
      // The month-by-month list is the whole point of the recap and runs long,
      // so the button that commits the write stays out of it.
      footer={
        <>
          {hasFailed && (
            <FieldError visible>{t("goals.recap.error")}</FieldError>
          )}

          <ActionButton
            onPress={onConfirm}
            disabled={isApplying}
            loading={isApplying}
          >
            {t(`goals.recap.${isApplying ? "applying" : "confirm"}`)}
          </ActionButton>
          <ActionButton
            variant="text"
            onPress={onDismiss}
            disabled={isApplying}
          >
            {t("common.cancel")}
          </ActionButton>
        </>
      }
    >
      {created === null ? (
        <InfoBanner>
          {t("goals.recap.intro", { count: changes.length })}
        </InfoBanner>
      ) : (
        <InfoBanner icon="calendar-blank-outline">
          {t(
            created.amount === null
              ? "goals.recap.createsVaried"
              : "goals.recap.creates",
            {
              count: created.count,
              from: capitalizeFirst(
                formatMonthName(
                  created.first.month,
                  created.first.year,
                  locale,
                ),
                locale,
              ),
              to: formatMonthName(
                created.last.month,
                created.last.year,
                locale,
              ),
              amount:
                created.amount === null
                  ? ""
                  : formatAmount(created.amount, currency),
              goal: goalName,
            },
          )}
        </InfoBanner>
      )}

      <View style={styles.list}>
        <SheetLabel>
          {t(
            reading.isAllNew ? "goals.recap.additions" : "goals.recap.changes",
            {
              count: changes.length,
            },
          )}
        </SheetLabel>
        <FormCard>
          {changes.map((month, index) => {
            const before = currentPlanMovement(month);
            const note = reading.notes[index];
            return (
              <FormRow
                key={`${month.year}-${month.month}`}
                isBold
                label={formatMonthLabel(month.month, month.year, locale)}
                caption={
                  note === null
                    ? undefined
                    : note.kind === "toCreate"
                      ? t("goals.simulator.toCreate")
                      : note.kind === "target"
                        ? t("goals.recap.targetPassed")
                        : t("goals.recap.deadline", {
                            total: formatAmount(note.total, currency),
                          })
                }
                trailing={
                  <View style={styles.amounts}>
                    {before !== 0 && (
                      <>
                        <Text
                          style={[
                            BRAND_TYPE.rowAmount,
                            TABULAR_DIGITS,
                            { color: v2.ink3 },
                          ]}
                        >
                          {formatAmount(before, currency)}
                        </Text>
                        <MaterialCommunityIcons
                          name="arrow-right"
                          size={ICON_SIZE.sm}
                          color={theme.colors.onSurfaceVariant}
                          importantForAccessibility="no"
                        />
                      </>
                    )}
                    <Text
                      style={[
                        BRAND_TYPE.rowAmount,
                        TABULAR_DIGITS,
                        { color: theme.colors.onSurface },
                      ]}
                    >
                      {formatAmount(month.simulatedAmount, currency)}
                    </Text>
                  </View>
                }
              />
            );
          })}
        </FormCard>
      </View>

      {first !== undefined && impact !== null && (
        <ImpactBlock
          {...impactBlockFor(
            impact,
            availableOfTitle(
              t,
              formatMonthName(first.month, first.year, locale),
            ),
            notes.length === 0 ? undefined : notes.join(" "),
          )}
          currency={currency}
        />
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.xs },
  amounts: { flexDirection: "row", alignItems: "center", gap: SPACING.xs },
});

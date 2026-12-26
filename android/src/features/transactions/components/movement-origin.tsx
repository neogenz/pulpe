import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, View } from "react-native";
import { ActivityIndicator, Switch } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { FormCard, FormRow, SheetCaption } from "@/core/ui/sheet-parts";
import { ICON_SIZE, SPACING } from "@/core/ui/theme";
import type { useSavingsGoalWithdrawalOptions } from "@/features/savings-goals/goals-queries";

type WithdrawalOptions = ReturnType<typeof useSavingsGoalWithdrawalOptions>;
export type WithdrawalOption = NonNullable<WithdrawalOptions["data"]>[number];

interface MovementOriginProps {
  isFromSavingsGoal: boolean;
  onToggle: (isOn: boolean) => void;
  options: WithdrawalOptions;
  selectedGoalId: string | null;
  chosenOption: WithdrawalOption | null;
  onPick: (goalId: string) => void;
  /** What the chosen goal has left once this income is taken out of it. */
  remaining: number | null;
}

/**
 * An income can be money coming in, or money coming back out of a pot the user
 * already filled. Only the second empties a goal, and the server needs to be
 * told which one this is.
 */
export function MovementOrigin({
  isFromSavingsGoal,
  onToggle,
  options,
  selectedGoalId,
  chosenOption,
  onPick,
  remaining,
}: MovementOriginProps) {
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const goals = options.data ?? [];

  return (
    <View style={styles.origin}>
      <FormCard>
        <FormRow
          label={t("budgets.mutations.activity.originTitle")}
          trailing={
            <Switch
              value={isFromSavingsGoal}
              onValueChange={onToggle}
              accessibilityLabel={t(
                "budgets.mutations.activity.originAccessibility",
              )}
            />
          }
        />
        {isFromSavingsGoal && options.isPending && (
          <ActivityIndicator
            style={styles.loading}
            accessibilityLabel={t("common.loading")}
          />
        )}
        {isFromSavingsGoal &&
          !options.isPending &&
          goals.map((option) => (
            <FormRow
              key={option.goalId}
              label={option.name}
              value={t("budgets.mutations.activity.originSaved", {
                amount: formatAmount(option.availableAmount, option.currency),
              })}
              valueColor={
                option.goalId === selectedGoalId ? v2.accentInk : undefined
              }
              trailing={
                option.goalId === selectedGoalId ? (
                  <MaterialCommunityIcons
                    name="check"
                    size={ICON_SIZE.md}
                    color={v2.accentInk}
                    importantForAccessibility="no"
                  />
                ) : (
                  <View style={styles.checkSlot} />
                )
              }
              onPress={() => onPick(option.goalId)}
              accessibilityState={{
                selected: option.goalId === selectedGoalId,
              }}
            />
          ))}
      </FormCard>

      {isFromSavingsGoal && !options.isPending && goals.length === 0 && (
        <SheetCaption>{t("budgets.mutations.activity.noGoals")}</SheetCaption>
      )}

      {/* What the goal has left afterwards, which is the number the
          choice is actually made on. */}
      {isFromSavingsGoal && chosenOption !== null && remaining !== null && (
        <SheetCaption>
          {`${chosenOption.name} · ${formatCurrency(
            chosenOption.availableAmount,
            chosenOption.currency,
          )} → ${formatCurrency(remaining, chosenOption.currency)}`}
        </SheetCaption>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  origin: { gap: SPACING.sm },
  loading: { paddingVertical: SPACING.md },
  checkSlot: { width: ICON_SIZE.md, height: ICON_SIZE.md },
});

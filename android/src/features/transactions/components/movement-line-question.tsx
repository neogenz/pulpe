import {
  BudgetFormulas,
  type BudgetLine,
  type SupportedCurrency,
  type Transaction,
  type TransactionKind,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { ChoiceChip } from "@/core/ui/choice-chip";
import { SheetLabel } from "@/core/ui/sheet-parts";
import { EMPHASIS, SPACING } from "@/core/ui/theme";

interface MovementLineQuestionProps {
  isEditing: boolean;
  isLocked: boolean;
  kind: TransactionKind;
  /** The first chip: the user's pick, the suggestion, or the line an edit sits in. */
  shownLine: BudgetLine | undefined;
  selectedLineId: string | null;
  hasEligibleLines: boolean;
  transactions: Transaction[];
  currency: SupportedCurrency;
  onPick: (lineId: string | null) => void;
  onPickOther: () => void;
}

/** « C'était prévu dans ton budget ? » */
export function MovementLineQuestion({
  isEditing,
  isLocked,
  kind,
  shownLine,
  selectedLineId,
  hasEligibleLines,
  transactions,
  currency,
  onPick,
  onPickOther,
}: MovementLineQuestionProps) {
  const { t } = useTranslation();

  // A revenue has no « reste »: its prévision says what it planned.
  const detailOf = (line: BudgetLine) =>
    kind === "income"
      ? t("budgets.mutations.activity.plannedChip", {
          amount: formatAmount(line.amount, currency),
        })
      : t("budgets.mutations.activity.leftChip", {
          amount: formatAmount(
            Math.max(
              BudgetFormulas.calculateConsumption(line, transactions).available,
              0,
            ),
            currency,
          ),
        });

  return (
    <View
      testID="movement-question"
      style={[styles.question, isLocked && !isEditing && styles.locked]}
    >
      <SheetLabel>{t("budgets.mutations.activity.question")}</SheetLabel>
      <View style={styles.chips}>
        {shownLine !== undefined && (
          <ChoiceChip
            label={shownLine.name}
            detail={detailOf(shownLine)}
            isSelected={selectedLineId === shownLine.id}
            disabled={isLocked}
            onPress={() => onPick(shownLine.id)}
          />
        )}
        {hasEligibleLines && !isEditing && (
          <ChoiceChip
            testID="movement-other-line"
            label={t("budgets.mutations.activity.other")}
            hasChevron
            disabled={isLocked}
            onPress={onPickOther}
          />
        )}
      </View>
      <View style={styles.chips}>
        <ChoiceChip
          testID="movement-unplanned"
          label={t("budgets.mutations.activity.unplanned")}
          isSelected={selectedLineId === null}
          disabled={isLocked}
          onPress={() => onPick(null)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  question: { gap: SPACING.sm + SPACING.xs / 2 },
  locked: { opacity: EMPHASIS.disabled },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
});

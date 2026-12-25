import {
  BudgetFormulas,
  type SeparatedTemplateLines,
  type SupportedCurrency,
  type TemplateLine,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";

import { recurrenceLabel } from "@/core/ui/vocabulary";
import { useTranslation } from "@/core/i18n/locale-store";
import { Amount } from "@/core/ui/amount";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { SectionHeader } from "@/core/ui/section-header";
import { formatAmount } from "@/core/ui/amount-format";
import { SPACING } from "@/core/ui/theme";
import { SeparatedAccountHeader } from "@/features/budget-details/components/separated-account-section";

import { templateLineSections } from "../template-vm";

interface TemplateLinesProps {
  lines: TemplateLine[];
  /** Under the model's own lines, outside its totals, one section per separated account. */
  separatedAccounts?: SeparatedTemplateLines[];
  currency: SupportedCurrency;
  /** Goals that exist: a line linked to one reads « liée à l'objectif ». */
  goalIds: ReadonlySet<string>;
  isDeleting: boolean;
  onEdit: (line: TemplateLine) => void;
  onDelete: (line: TemplateLine) => void;
}

/**
 * The model's forecasts, grouped by nature — income first, then what leaves —
 * each group a titled ledger card. A row opens its editor; a long press asks to
 * remove it, which is the gesture the budget's own rows already answer to, and
 * keeps two icon buttons from eating the name on every line.
 */
export function TemplateLines({
  lines,
  separatedAccounts = [],
  currency,
  goalIds,
  isDeleting,
  onEdit,
  onDelete,
}: TemplateLinesProps) {
  const { t } = useTranslation();
  // The board's rows carry no recurrence for the usual « chaque mois »: only
  // what sets a line apart is said.
  const subtitleOf = (line: TemplateLine) => {
    const parts = [
      line.recurrence === "fixed" ? null : recurrenceLabel(t, line.recurrence),
      line.savingsGoalId !== null && goalIds.has(line.savingsGoalId)
        ? t("templates.detail.linkedToGoal")
        : null,
    ].filter((part): part is string => part !== null);
    return parts.length === 0 ? undefined : parts.join(" · ");
  };

  const row = (line: TemplateLine) => (
    <LedgerRow
      key={line.id}
      title={line.name}
      subtitle={subtitleOf(line)}
      trailing={
        <Amount size="row" numberOfLines={1}>
          {`${line.kind === "income" ? "+" : ""}${formatAmount(line.amount, currency)}`}
        </Amount>
      }
      hasChevron
      onPress={() => onEdit(line)}
      onLongPress={isDeleting ? undefined : () => onDelete(line)}
      accessibilityLabel={t("templates.lines.editAccessibility", {
        name: line.name,
      })}
      accessibilityHint={t("templates.lines.longPressHint")}
    />
  );

  return (
    <>
      {templateLineSections(lines).map((section) => (
        <View key={section.kind} style={styles.section}>
          <SectionHeader
            title={t(`templates.sections.${section.kind}`)}
            total={formatAmount(section.total, currency)}
          />

          <LedgerCard dividerInset={SPACING.md}>
            {section.lines.map(row)}
          </LedgerCard>
        </View>
      ))}
      {separatedAccounts.map((account) => {
        const totals = BudgetFormulas.calculateTemplateTotals(account.lines);
        return (
          <View key={account.accountId} style={styles.section}>
            <SeparatedAccountHeader
              accountName={account.accountName}
              income={totals.totalIncome}
              expenses={totals.totalExpenses}
              currency={currency}
            />
            <LedgerCard dividerInset={SPACING.md}>
              {account.lines.map(row)}
            </LedgerCard>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm },
});

import type {
  BudgetLine,
  BudgetSparse,
  SupportedCurrency,
  Transaction,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { formatAmount } from "@/core/ui/amount-format";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { formatMonthName } from "@/core/ui/date-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
} from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  LEGEND_LABEL,
  SPACING,
  TABULAR_DIGITS,
} from "@/core/ui/theme";

import { toCents } from "../balance-scrub";
import {
  calculationRows,
  formulaAmount,
  gapCauses,
} from "../calculation-presentation";
import type { CurrentMonthViewModel } from "../current-month-view-model";
import {
  type HeroPresentation,
  rhythmSentence,
} from "../home-hero-presentation";
import { reportTitle } from "../month-recap";

interface CalculationSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  viewModel: CurrentMonthViewModel;
  /** The hero's own reading of the plan, so the two surfaces quote one number. */
  presentation: HeroPresentation;
  budgetLines: BudgetLine[];
  transactions: Transaction[];
  currency: SupportedCurrency;
  month: number;
  year: number;
  /** Names the report after the budget it comes from. */
  budgets: BudgetSparse[];
  periodEnd: Date;
  /** « Comparer avec mes comptes », offered once the month's budget is loaded. */
  onReconcile?: () => void;
}

/**
 * « Le calcul », opened from the Accueil's hero: the disponible, the formula
 * that makes it, its gap to the plan explained, and the pointed balance that
 * leads to the reconciliation. The budget detail keeps `RealizedBalanceSheet`.
 * Mirrors `CalculationSheet` on iOS.
 */
export function CalculationSheet({
  isVisible,
  onDismiss,
  viewModel,
  presentation,
  budgetLines,
  transactions,
  currency,
  month,
  year,
  budgets,
  periodEnd,
  onReconcile,
}: CalculationSheetProps) {
  const { locale, t } = useTranslation();
  const theme = useTheme();
  const areHidden = useAmountVisibility((state) => state.areAmountsHidden);
  const muted = { color: theme.colors.onSurfaceVariant };
  const { metrics, realized, trajectory } = viewModel;
  const formula = (value: number) => formulaAmount(value, currency, areHidden);

  const rows = calculationRows(t, {
    budgetLines,
    transactions,
    rollover: metrics.rollover,
    reportTitle: reportTitle(t, locale, { month, year }, budgets),
  });

  const gap = toCents(presentation.variance) / 100;
  const causes =
    gap < 0
      ? gapCauses(t, budgetLines, transactions, (value) =>
          formatAmount(value, currency),
        )
      : null;
  const rhythm =
    trajectory &&
    rhythmSentence(t, locale, {
      trajectory,
      periodEnd,
      currency,
      amountsHidden: areHidden,
    });
  const explanation = [causes, rhythm].filter(Boolean).join(" ");

  const balance = formatAmount(realized.realizedBalance, currency);
  const sentence = t("home.calculation.checkedBalance", { amount: balance });
  const at = sentence.indexOf(balance);

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("home.hero.calculation")}
      footer={
        <View style={styles.footer}>
          <Text style={[LEGEND_LABEL, muted, styles.centered]}>
            {sentence.slice(0, at)}
            <Text
              style={[
                TABULAR_DIGITS,
                styles.bold,
                { color: theme.colors.onSurface },
              ]}
            >
              {balance}
            </Text>
            {sentence.slice(at + balance.length)}
          </Text>
          {onReconcile !== undefined && (
            <ActionButton variant="secondary" onPress={onReconcile}>
              {t("home.calculation.compare")}
            </ActionButton>
          )}
        </View>
      }
    >
      <View style={styles.figure}>
        <SheetLabel>
          {t("home.calculation.available", {
            month: formatMonthName(month, year, locale),
          })}
        </SheetLabel>
        <HeroAmount
          value={metrics.remaining}
          currency={currency}
          size="balance"
        />
      </View>

      <FormCard testID="calculation-formula">
        {[
          ...rows.map((row, index) => (
            <FormRow
              key={index}
              label={row.title}
              caption={row.caption}
              trailing={<Amount size="row">{formula(row.amount)}</Amount>}
            />
          )),
          <FormRow
            key="total"
            isBold
            label={t("home.calculation.total")}
            trailing={
              <Amount size="row" style={BRAND_TYPE.totalFigure}>
                {formatAmount(metrics.remaining, currency)}
              </Amount>
            }
          />,
        ]}
      </FormCard>

      <View style={styles.section}>
        <SheetLabel>{t("home.calculation.plan")}</SheetLabel>
        <FormCard testID="calculation-plan">
          <FormRow
            label={t("home.calculation.gap")}
            caption={t("home.calculation.plannedAtStart", {
              amount: formatAmount(presentation.plannedBalance, currency),
            })}
            trailing={
              <Amount
                size="row"
                tone={gap < 0 ? "overBudget" : "neutral"}
                style={gap > 0 && { color: theme.colors.primary }}
              >
                {formula(gap)}
              </Amount>
            }
          />
        </FormCard>
        {/* Names what was spent where: hidden with the amounts, as iOS blurs it. */}
        {explanation !== "" && !areHidden && (
          <SheetCaption>{explanation}</SheetCaption>
        )}
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  figure: { gap: SPACING.xs },
  section: { gap: SPACING.sm },
  footer: { gap: SPACING.sm },
  centered: { textAlign: "center" },
  bold: { fontWeight: "700" },
});

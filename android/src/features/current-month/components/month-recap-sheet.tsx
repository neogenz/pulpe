import {
  type BudgetSparse,
  periodFromIndex,
  periodIndex,
  type SupportedCurrency,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { formatAmount, formatSignedAmount } from "@/core/ui/amount-format";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import {
  capitalizeFirst,
  elidedKey,
  formatMonthName,
} from "@/core/ui/date-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
} from "@/core/ui/sheet-parts";
import { BRAND_TYPE, SPACING } from "@/core/ui/theme";
import { useBudgetDetails } from "@/features/budgets/budget-queries";

import {
  reportTitle,
  recapFindings,
  recapSpending,
  type MonthRecap,
} from "../month-recap";

interface MonthRecapSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  recap: MonthRecap;
  currency: SupportedCurrency;
  /** Names the report after the budget it comes from. */
  budgets: BudgetSparse[];
  /** « C'est noté »: retires the row. */
  onAcknowledge: () => void;
  onShowBudget: () => void;
}

/**
 * « Bilan d'octobre »: what the closed month carried over, the summary that
 * adds up to it, and « Ce qui a compté » read from that month's details.
 * Read-only. `MonthRecapSheet` on iOS.
 */
export function MonthRecapSheet({
  isVisible,
  onDismiss,
  recap,
  currency,
  budgets,
  onAcknowledge,
  onShowBudget,
}: MonthRecapSheetProps) {
  const { locale, t } = useTranslation();
  const financial = useFinancialColors();
  // A failed load only drops « Ce qui a compté ».
  const details = useBudgetDetails(isVisible ? recap.budgetId : null).data;
  // The formatters read the mask without subscribing to it.
  useAmountVisibility((state) => state.areAmountsHidden);
  const amount = (value: number) => formatAmount(value, currency);
  const signed = (value: number) => formatSignedAmount(value, currency);
  const closedName = formatMonthName(recap.month, recap.year, locale);
  const opened = periodFromIndex(periodIndex(recap) + 1);
  const openedName = formatMonthName(opened.month, opened.year, locale);
  const findings =
    details === undefined
      ? []
      : recapFindings(
          t,
          details.budgetLines,
          details.transactions,
          closedName,
          amount,
        );
  const figure = (value: number) => (
    <Text style={BRAND_TYPE.rowAmount}>{signed(value)}</Text>
  );

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t(elidedKey("home.recap.title", closedName), {
        month: closedName,
      })}
      footer={
        <View style={styles.actions}>
          <ActionButton onPress={onAcknowledge}>
            {t("home.recap.acknowledge")}
          </ActionButton>
          <ActionButton variant="text" onPress={onShowBudget}>
            {t(elidedKey("home.recap.showBudget", closedName), {
              month: closedName,
            })}
          </ActionButton>
        </View>
      }
    >
      <View style={styles.carryOver}>
        <SheetLabel>
          {t("home.recap.finished", {
            month: capitalizeFirst(closedName, locale),
          })}
        </SheetLabel>
        <HeroAmount
          value={recap.carriedOver}
          currency={currency}
          size="balance"
        />
        <SheetCaption>
          {t("home.recap.carriedCaption", { month: openedName })}
        </SheetCaption>
      </View>

      <FormCard testID="month-recap-summary">
        <FormRow
          label={t("home.recap.income")}
          trailing={figure(recap.income)}
        />
        <FormRow
          label={reportTitle(t, locale, recap, budgets)}
          trailing={figure(recap.previousRollover)}
        />
        <FormRow
          label={t("home.recap.expenses")}
          trailing={figure(-recapSpending(recap))}
        />
        <FormRow
          label={t("home.recap.savings")}
          trailing={figure(-recap.savings)}
        />
        <FormRow
          isBold
          label={t("home.recap.finalBalance")}
          // A balance, not a term of the sum: no « + » in front.
          trailing={
            <Text style={BRAND_TYPE.totalFigure}>
              {(recap.carriedOver < 0 ? signed : amount)(recap.carriedOver)}
            </Text>
          }
        />
      </FormCard>

      {findings.length > 0 && (
        <View style={styles.findings}>
          <SheetLabel>{t("home.recap.findings.title")}</SheetLabel>
          <FormCard testID="month-recap-findings">
            {findings.map((finding) => (
              <FormRow
                key={finding.title}
                isBold
                label={finding.title}
                caption={finding.subtitle}
                trailing={
                  finding.overrun === undefined ? undefined : (
                    <Text
                      style={[
                        BRAND_TYPE.rowAmount,
                        { color: financial.overBudget },
                      ]}
                    >
                      {signed(finding.overrun)}
                    </Text>
                  )
                }
              />
            ))}
          </FormCard>
        </View>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  carryOver: { alignItems: "center", gap: SPACING.xs },
  findings: { gap: SPACING.sm },
  actions: { gap: SPACING.xs },
});

import { moneyDifference, type SupportedCurrency } from "pulpe-shared";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { HeroAmount } from "@/core/ui/hero-amount";
import {
  useFinancialColors,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import {
  FormCard,
  FormRow,
  SheetCaption,
  SheetLabel,
} from "@/core/ui/sheet-parts";
import {
  ACCESSIBLE_FONT_SCALE,
  BRAND_TYPE,
  LEGEND_LABEL,
  RADIUS,
  SHEET,
  SPACING,
} from "@/core/ui/theme";

import { formulaAmount } from "../calculation-presentation";
import type {
  CurrentMonthViewModel,
  RealizedMetrics,
} from "../current-month-view-model";
import { ForecastSection } from "./forecast-section";

const METER_HEIGHT = 4;

interface RealizedBalanceSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  metrics: CurrentMonthViewModel["metrics"];
  realized: RealizedMetrics;
  currency: SupportedCurrency;
  /** The month this sheet reads; the period in force when absent. */
  period?: { month: number; year: number };
  /** « Comparer avec mes comptes », offered wherever a budget is loaded to hold against the bank. */
  onReconcile?: () => void;
}

/**
 * The pointed balance the user can hold against their
 * bank, how it leads to the disponible, what is pointed of each nature, then
 * where the coming months land. Same parts as `CalculationSheet`.
 */
export function RealizedBalanceSheet({
  isVisible,
  onDismiss,
  metrics,
  realized,
  currency,
  period,
  onReconcile,
}: RealizedBalanceSheetProps) {
  const { t } = useTranslation();
  const hero = useHeroColors();
  const amount = (value: number) => formatAmount(value, currency);

  const plannedSpending = moneyDifference(
    metrics.totalExpenses,
    metrics.totalSavings,
  );
  // To the centime: a float residue of the sums would announce « 0 CHF »
  // still expected or over plan.
  const overPlan = moneyDifference(realized.realizedSpending, plannedSpending);
  const pendingIncome = moneyDifference(
    metrics.totalIncome,
    realized.realizedIncome,
  );
  const ofPlanned = (planned: number) =>
    t("home.realized.ofPlanned", { amount: amount(planned) });

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("home.realized.title")}
      footer={
        onReconcile === undefined ? undefined : (
          <ActionButton variant="secondary" onPress={onReconcile}>
            {t("home.calculation.compare")}
          </ActionButton>
        )
      }
    >
      <View style={styles.figure}>
        <SheetLabel>{t("home.realized.checkedBalance")}</SheetLabel>
        <HeroAmount
          value={realized.realizedBalance}
          currency={currency}
          size="balance"
        />
        <SheetCaption>
          {realized.realizedBalance < 0 && (
            <Text style={[styles.bold, { color: hero.caution }]}>
              {`${t("home.realized.belowZero")} `}
            </Text>
          )}
          {t("home.realized.bankPromise")}
        </SheetCaption>
      </View>

      <BridgeCard metrics={metrics} realized={realized} currency={currency} />

      <View style={styles.section}>
        <SheetLabel>{t("home.realized.checkedKinds")}</SheetLabel>
        <FormCard testID="realized-kinds">
          <KindRow
            title={t("home.realized.expense")}
            actual={realized.realizedSpending}
            planned={plannedSpending}
            currency={currency}
            overrun={
              overPlan > 0
                ? t("home.realized.overPlan", { amount: amount(overPlan) })
                : undefined
            }
            caption={
              overPlan > 0
                ? ofPlanned(plannedSpending)
                : `${t("home.realized.margin", { amount: amount(-overPlan) })} · ${ofPlanned(plannedSpending)}`
            }
          />
          <KindRow
            title={t("home.realized.income")}
            actual={realized.realizedIncome}
            currency={currency}
            caption={
              pendingIncome > 0
                ? t("home.realized.incomePending", {
                    amount: amount(pendingIncome),
                  })
                : t("home.realized.incomeArrived")
            }
          />
          <KindRow
            title={t("home.realized.savings")}
            actual={realized.realizedSavings}
            planned={metrics.totalSavings}
            currency={currency}
            caption={ofPlanned(metrics.totalSavings)}
          />
        </FormCard>
      </View>

      <ForecastSection currency={currency} period={period} />
    </FormModal>
  );
}

/**
 * From the pointed balance to the « Disponible à dépenser » the budget shows.
 * What is still to go out is the rest of the gap, so the rows always add up. It
 * is never negative: the rollover cancels out, leaving totalExpenses −
 * realizedExpenses (plus any income beyond plan), and a pointed envelope never
 * exceeds its envelope.
 */
function BridgeCard({
  metrics,
  realized,
  currency,
}: Pick<RealizedBalanceSheetProps, "metrics" | "realized" | "currency">) {
  const { t } = useTranslation();
  const areHidden = useAmountVisibility((state) => state.areAmountsHidden);
  const checked = realized.checkedItemsCount;
  const total = realized.totalItemsCount;
  const incoming = Math.max(
    moneyDifference(metrics.totalIncome, realized.realizedIncome),
    0,
  );
  const outgoing = moneyDifference(
    realized.realizedBalance + incoming,
    metrics.remaining,
  );
  const amount = (value: number) => formatAmount(value, currency);
  const signed = (value: number) => formulaAmount(value, currency, areHidden);
  const steps = [
    {
      label: t("home.realized.bridge.checked"),
      value: realized.realizedBalance,
      printed: signed(realized.realizedBalance),
      caption:
        total > 0
          ? `${checked} ${t("home.realized.checkedCount", { count: checked })}, ${total - checked} ${t("home.realized.toCheck")}`
          : undefined,
    },
    {
      label: t("home.realized.bridge.incoming"),
      value: incoming,
      printed: signed(incoming),
    },
    {
      label: t("home.realized.bridge.outgoing"),
      value: outgoing,
      printed: signed(-outgoing),
      // Income received beyond the plan is part of the gap, and no expense.
      caption:
        moneyDifference(realized.realizedIncome, metrics.totalIncome) <= 0
          ? t("home.realized.bridge.outgoingCaption")
          : undefined,
    },
  ].filter(({ value }, index) => index === 0 || value > 0);

  return (
    <FormCard testID="realized-bridge">
      {steps.map(({ label, value, printed, caption }) => (
        <FormRow
          key={label}
          label={label}
          caption={caption}
          trailing={<Amount size="row">{printed}</Amount>}
          accessibilityLabel={[label, formatCurrency(value, currency), caption]
            .filter(Boolean)
            .join(", ")}
        />
      ))}
      <FormRow
        isBold
        label={t("home.calculation.total")}
        trailing={
          <Amount size="row" style={BRAND_TYPE.totalFigure}>
            {amount(metrics.remaining)}
          </Amount>
        }
        accessibilityLabel={`${t("home.calculation.total")}, ${formatCurrency(metrics.remaining, currency)}`}
      />
    </FormCard>
  );
}

/** What is pointed of one nature: its amount, how much of the plan it makes, ochre only past it. */
function KindRow({
  title,
  actual,
  planned,
  currency,
  caption,
  overrun,
}: {
  title: string;
  actual: number;
  /** Absent for income: there is nothing there not to go past, so no bar. */
  planned?: number;
  currency: SupportedCurrency;
  caption: string;
  /** « +102 au-delà du prévu »: only an overrun has one. */
  overrun?: string;
}) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  const stacksAmount = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const isOver = overrun !== undefined;
  const muted = theme.colors.onSurfaceVariant;
  const share =
    planned !== undefined && planned > 0
      ? Math.min(Math.max(actual / planned, 0), 1)
      : 0;

  return (
    <View
      accessible
      accessibilityLabel={[
        title,
        formatCurrency(actual, currency),
        overrun,
        caption,
      ]
        .filter(Boolean)
        .join(", ")}
      style={[styles.kind, stacksAmount && styles.kindStacked]}
    >
      <View style={[styles.kindText, stacksAmount && styles.kindTextStacked]}>
        <Text style={[styles.kindTitle, { color: theme.colors.onSurface }]}>
          {title}
        </Text>
        {planned !== undefined && (
          <View style={[styles.meter, { backgroundColor: v2.sunk }]}>
            <View
              testID="realized-meter"
              style={{
                width: `${(isOver ? 1 : share) * 100}%`,
                height: METER_HEIGHT,
                backgroundColor: isOver ? financial.overBudget : muted,
              }}
            />
          </View>
        )}
        <Text style={[LEGEND_LABEL, { color: muted }]}>
          {isOver && (
            <Text style={[styles.bold, { color: financial.overBudget }]}>
              {`${overrun} · `}
            </Text>
          )}
          {caption}
        </Text>
      </View>
      <Amount size="row">{formatAmount(actual, currency)}</Amount>
    </View>
  );
}

const styles = StyleSheet.create({
  figure: { gap: SPACING.xs },
  section: { gap: SPACING.sm },
  bold: { fontWeight: "700" },
  kind: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
    paddingVertical: SPACING.sm + SPACING.xxs,
  },
  kindStacked: { flexDirection: "column", alignItems: "stretch" },
  kindText: { flex: 1, gap: SPACING.xs },
  // In a column, flex: 1 would give the words no height of their own.
  kindTextStacked: { flex: 0 },
  kindTitle: { fontSize: 16, lineHeight: 22 },
  meter: {
    height: METER_HEIGHT,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
});

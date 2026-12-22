import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Fragment, type ReactNode } from "react";
import {
  moneyDifference,
  type SupportedCurrency,
  type TransactionKind,
} from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Amount } from "@/core/ui/amount";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import {
  useCardSurface,
  useFinancialColors,
  useHeroColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { SheetCaption, SheetLabel } from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TABULAR_DIGITS,
  TINT_ALPHA,
} from "@/core/ui/theme";
import { KIND_ICONS } from "@/core/ui/vocabulary";

import type {
  CurrentMonthViewModel,
  RealizedMetrics,
} from "../current-month-view-model";
import { ForecastSection } from "./forecast-section";

/** One dot per item up to this many; past it, a dot is too small to count. */
const CHECK_DOT_LIMIT = 50;
const CHECK_DOT_COLUMNS = 25;
const CHECK_DOT_BORDER = 2;
const PERCENT = 100;
const FLOW_BAR_HEIGHT = 12;
const BAR_HEIGHT = 6;
const PLAN_TICK_WIDTH = 2;
const TILE_DISC = 28;

interface RealizedBalanceSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  metrics: CurrentMonthViewModel["metrics"];
  realized: RealizedMetrics;
  currency: SupportedCurrency;
  /** The month this sheet reads; the period in force when absent. */
  period?: { month: number; year: number };
  /** "Rapprocher mes comptes", offered wherever a budget is loaded to hold against the bank. */
  onReconcile?: () => void;
}

/**
 * What the month has actually done, as against what it planned, then where the
 * coming months land. The pointed balance sits flat on the sheet the user can compare
 * against their bank app — the whole point of pointing operations. Mirrors
 * `RealizedBalanceSheet` on iOS.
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
  const theme = useTheme();
  const financial = useFinancialColors();
  const v2 = useV2Colors();
  const muted = { color: theme.colors.onSurfaceVariant };
  const spent = realized.realizedSpending;
  const plannedSpending = moneyDifference(
    metrics.totalExpenses,
    metrics.totalSavings,
  );
  // To the centime: a float residue of the sums would announce « 0 CHF »
  // still expected or over plan.
  const pendingIncome = moneyDifference(
    metrics.totalIncome,
    realized.realizedIncome,
  );
  const overPlan = moneyDifference(spent, plannedSpending);
  const amount = (value: number) => formatCurrency(value, currency);

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("home.realized.title")}
    >
      <CheckedBalanceCard
        metrics={metrics}
        realized={realized}
        currency={currency}
      />
      {/* Right under the balance it checks against the bank. */}
      {onReconcile !== undefined && (
        <ActionButton
          variant="secondary"
          icon="bank-outline"
          onPress={onReconcile}
        >
          {t("home.reconcile.title")}
        </ActionButton>
      )}

      <View style={styles.section}>
        <Text
          style={[BRAND_TYPE.sectionTitle, { color: theme.colors.onSurface }]}
        >
          {t("home.realized.plannedVsActual")}
        </Text>
        <KindTile
          kind="expense"
          title={t("home.realized.expense")}
          tint={financial.expense}
        >
          <View style={styles.amountRow}>
            <Amount size="hero" tone="expense" style={styles.shrink}>
              {amount(spent)}
            </Amount>
            <Text variant="bodySmall" style={muted}>
              {t("home.realized.ofPlanned", {
                amount: amount(plannedSpending),
              })}
            </Text>
          </View>
          <PlanBar
            actual={spent}
            planned={plannedSpending}
            tint={financial.expense}
            track={`${financial.expense}${TINT_ALPHA.icon}`}
            overrun={financial.overBudget}
            height={FLOW_BAR_HEIGHT}
          />
          {overPlan > 0 ? (
            <Text variant="labelMedium" style={{ color: financial.overBudget }}>
              {t("home.realized.overPlan", { amount: amount(overPlan) })}
            </Text>
          ) : (
            <Text variant="bodySmall" style={muted}>
              {t("home.realized.margin", { amount: amount(-overPlan) })}
            </Text>
          )}
        </KindTile>

        <View style={styles.tileRow}>
          <KindTile
            kind="income"
            title={t("home.realized.income")}
            tint={financial.income}
          >
            <Amount size="row" tone="income">
              {amount(realized.realizedIncome)}
            </Amount>
            <View style={styles.label}>
              <MaterialCommunityIcons
                name={pendingIncome > 0 ? "clock-outline" : "check"}
                size={ICON_SIZE.sm}
                color={theme.colors.onSurfaceVariant}
              />
              <Text variant="bodySmall" style={[styles.shrink, muted]}>
                {pendingIncome > 0
                  ? t("home.realized.incomePending", {
                      amount: amount(pendingIncome),
                    })
                  : t("home.realized.incomeArrived")}
              </Text>
            </View>
          </KindTile>
          <KindTile
            kind="saving"
            title={t("home.realized.savings")}
            tint={financial.savings}
          >
            <Amount size="row" tone="savings">
              {amount(realized.realizedSavings)}
            </Amount>
            <PlanBar
              actual={realized.realizedSavings}
              planned={metrics.totalSavings}
              tint={financial.savings}
              track={v2.sunk}
              height={BAR_HEIGHT}
            />
            <Text variant="bodySmall" style={muted}>
              {t("home.realized.ofPlanned", {
                amount: amount(metrics.totalSavings),
              })}
            </Text>
          </KindTile>
        </View>
      </View>

      <ForecastSection currency={currency} period={period} />
    </FormModal>
  );
}

/** The pointed balance on the paper, and how much of the month is pointed: one dot per item. */
function CheckedBalanceCard({
  metrics,
  realized,
  currency,
}: {
  metrics: CurrentMonthViewModel["metrics"];
  realized: RealizedMetrics;
  currency: SupportedCurrency;
}) {
  const { t } = useTranslation();
  const hero = useHeroColors();
  const v2 = useV2Colors();
  const checked = realized.checkedItemsCount;
  const total = realized.totalItemsCount;
  const share = total > 0 ? checked / total : 0;
  // From the pointed balance to the "Disponible à dépenser" budget details
  // shows. The outflow is the rest of the gap, so the line always adds up. It
  // is never negative: the rollover cancels out, leaving totalExpenses −
  // realizedExpenses (plus any income beyond plan), and a pointed envelope
  // never exceeds its envelope.
  const incoming = Math.max(
    moneyDifference(metrics.totalIncome, realized.realizedIncome),
    0,
  );
  const outgoing = moneyDifference(
    realized.realizedBalance + incoming,
    metrics.remaining,
  );
  const bridge = [
    { sign: "", amount: realized.realizedBalance, label: "checked" },
    ...(incoming > 0
      ? [{ sign: " + ", amount: incoming, label: "incoming" }]
      : []),
    ...(outgoing > 0
      ? [{ sign: " − ", amount: outgoing, label: "outgoing" }]
      : []),
    {
      sign: " = ",
      amount: Math.abs(metrics.remaining),
      label: metrics.remaining < 0 ? "deficit" : "available",
    },
  ] as const;

  return (
    <View style={styles.balance}>
      <SheetLabel>{t("home.realized.checkedBalance")}</SheetLabel>
      {/* Centimes when the balance has some: the bridge below adds up to the
          centime and the figure has to be one of its terms. */}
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

      {total > 0 && (
        <>
          {total > CHECK_DOT_LIMIT ? (
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={`${Math.round(share * PERCENT)}%`}
              style={[styles.share, { backgroundColor: v2.sunk }]}
            >
              <View
                style={[
                  styles.shareFill,
                  { backgroundColor: hero.ink, width: `${share * PERCENT}%` },
                ]}
              />
            </View>
          ) : (
            <View
              style={styles.dots}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              {Array.from({ length: total }, (_, index) => (
                <View key={index} style={styles.dotCell}>
                  <View
                    style={[
                      styles.dot,
                      index < checked
                        ? { backgroundColor: hero.ink }
                        : {
                            borderColor: v2.pointRing,
                            borderWidth: CHECK_DOT_BORDER,
                          },
                    ]}
                  />
                </View>
              ))}
            </View>
          )}
          <View style={styles.counts}>
            <Text
              variant="labelMedium"
              style={[TABULAR_DIGITS, { color: hero.support }]}
            >
              <Text style={styles.bold}>{checked}</Text>
              {` ${t("home.realized.checkedCount", { count: checked })}`}
            </Text>
            <Text
              variant="labelMedium"
              style={[TABULAR_DIGITS, { color: hero.support }]}
            >
              <Text style={styles.bold}>{total - checked}</Text>
              {` ${t("home.realized.toCheck")}`}
            </Text>
          </View>
        </>
      )}

      {(incoming > 0 || outgoing > 0) && (
        <View style={[styles.bridge, { borderTopColor: v2.line }]}>
          {/* Never rounded to the unit: rounded terms would stop adding up. */}
          <Text
            variant="bodySmall"
            style={[TABULAR_DIGITS, { color: hero.support }]}
          >
            {bridge.map((term) => (
              <Fragment key={term.label}>
                {term.sign}
                <Text style={[styles.bold, { color: hero.ink }]}>
                  {formatAmount(term.amount, currency)}
                </Text>
                {` ${t(`home.realized.bridge.${term.label}`)}`}
              </Fragment>
            ))}
          </Text>
        </View>
      )}
    </View>
  );
}

/** A nature's tile: its glyph and name, then whatever the nature has to say. */
function KindTile({
  kind,
  title,
  tint,
  children,
}: {
  kind: TransactionKind;
  title: string;
  tint: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const cardSurface = useCardSurface();

  return (
    <View accessible style={[styles.tile, cardSurface]}>
      <View style={styles.label}>
        <View
          style={[
            styles.tileDisc,
            { backgroundColor: `${tint}${TINT_ALPHA.icon}` },
          ]}
        >
          <MaterialCommunityIcons
            name={KIND_ICONS[kind]}
            size={ICON_SIZE.sm}
            color={tint}
          />
        </View>
        <Text variant="labelLarge">{title}</Text>
      </View>
      {children}
    </View>
  );
}

/**
 * Actual against plan. Past the plan the whole track turns over-budget and the
 * fill shrinks to the plan's share of it, with a tick where the plan ends: the
 * two ambers alone are too close to tell apart in the dark.
 */
function PlanBar({
  actual,
  planned,
  tint,
  track,
  overrun,
  height,
}: {
  actual: number;
  planned: number;
  tint: string;
  track: string;
  overrun?: string;
  height: number;
}) {
  const theme = useTheme();
  const isOver = overrun !== undefined && actual > planned;
  const ratio = isOver ? planned / actual : planned > 0 ? actual / planned : 0;
  const fill = `${Math.min(Math.max(ratio, 0), 1) * PERCENT}%` as const;

  return (
    <View
      style={[
        styles.track,
        { height, backgroundColor: isOver ? overrun : track },
      ]}
    >
      <View style={[styles.fill, { width: fill, backgroundColor: tint }]} />
      {isOver && (
        <View
          style={[
            styles.planTick,
            { left: fill, backgroundColor: theme.colors.onSurface },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  balance: { gap: SPACING.sm },
  share: { height: 6, borderRadius: RADIUS.full, overflow: "hidden" },
  shareFill: { height: "100%", borderRadius: RADIUS.full },
  bold: { fontWeight: "700" },
  dots: { flexDirection: "row", flexWrap: "wrap", rowGap: SPACING.xs },
  dotCell: {
    width: `${PERCENT / CHECK_DOT_COLUMNS}%`,
    aspectRatio: 1,
    padding: SPACING.xxs,
  },
  dot: { flex: 1, borderRadius: RADIUS.full },
  counts: { flexDirection: "row", justifyContent: "space-between" },
  bridge: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.md },
  section: { gap: SPACING.sm, marginTop: SPACING.sm },
  tileRow: { flexDirection: "row", gap: SPACING.sm },
  tile: {
    flex: 1,
    borderRadius: RADIUS.card,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  tileDisc: {
    width: TILE_DISC,
    height: TILE_DISC,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  amountRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  shrink: { flexShrink: 1 },
  track: {
    flexDirection: "row",
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: RADIUS.full },
  planTick: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: PLAN_TICK_WIDTH,
    marginLeft: -PLAN_TICK_WIDTH / 2,
  },
});

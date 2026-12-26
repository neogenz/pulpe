import type { SupportedCurrency } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { Amount } from "@/core/ui/amount";
import { formatAmount } from "@/core/ui/amount-format";
import { HandTick } from "@/core/ui/hand-marks";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { LedgerCard, LedgerRow } from "@/core/ui/ledger";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { SectionHeader } from "@/core/ui/section-header";
import { RADIUS, SPACING } from "@/core/ui/theme";

import type { ThisMonth } from "../goal-presentation";

const MARK = 28;
const RING = 2;

export interface PlanButton {
  title: string;
  /** « Tu choisis le montant… » only where the button writes a plan. */
  explainsChoice: boolean;
  onPress: () => void;
}

interface GoalThisMonthProps {
  month: ThisMonth | null;
  /** « Vise X par mois pour finir en juin. » */
  sentence: string | null;
  plan: PlanButton | null;
  currency: SupportedCurrency;
  /** The month's budget, when the app already holds it. */
  onOpenMonth?: () => void;
}

/**
 * « Ce mois-ci » — `GoalThisMonthCard.swift`: what this month asks, whether it
 * is pointed, the pace in one sentence and the page's single button. Absent
 * when none of them has anything to say.
 */
export function GoalThisMonth({
  month,
  sentence,
  plan,
  currency,
  onOpenMonth,
}: GoalThisMonthProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();

  if (month === null && sentence === null && plan === null) return null;

  return (
    <View style={styles.section}>
      <SectionHeader title={t("goals.detail.thisMonth")} />
      {month !== null && (
        <LedgerCard>
          <LedgerRow
            title={month.title}
            subtitle={month.subtitle}
            hasChevron={onOpenMonth !== undefined}
            onPress={onOpenMonth}
            leading={
              <PointMark
                isPointed={month.isPointed}
                label={t(
                  month.isPointed
                    ? "budgets.detail.filters.checked"
                    : "budgets.detail.filters.unchecked",
                )}
              />
            }
            trailing={
              <Amount size="row">{formatAmount(month.amount, currency)}</Amount>
            }
          />
        </LedgerCard>
      )}
      {sentence !== null && (
        <Text
          variant="bodyMedium"
          style={[
            styles.sentence,
            { backgroundColor: v2.sunk, color: theme.colors.onSurfaceVariant },
          ]}
        >
          {sentence}
        </Text>
      )}
      {plan !== null && (
        <View style={styles.plan}>
          <ActionButton
            variant="primary"
            onPress={plan.onPress}
            // On a narrow phone the longest ranges keep their last month up to here.
            maxFontSizeMultiplier={1.1}
          >
            {plan.title}
          </ActionButton>
          {plan.explainsChoice && (
            <Text
              variant="bodySmall"
              style={[styles.explain, { color: theme.colors.onSurfaceVariant }]}
            >
              {t("goals.detail.plan.explain")}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { gap: SPACING.sm },
  sentence: { padding: SPACING.md, borderRadius: RADIUS.card },
  plan: { gap: SPACING.xs },
  explain: { textAlign: "center" },
});

/**
 * The month's pointing, shown and not pressed: pointing happens in the budget.
 * A hand-drawn tick when it is done, the empty ring when it is not.
 */
function PointMark({
  isPointed,
  label,
}: {
  isPointed: boolean;
  label: string;
}) {
  const v2 = useV2Colors();

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityRole="image"
      style={[
        styles.mark,
        !isPointed && { borderWidth: RING, borderColor: v2.pointRing },
      ]}
    >
      {isPointed && <HandTick />}
    </View>
  );
}

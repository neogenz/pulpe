import type { SupportedCurrency } from "pulpe-shared";
import { CURRENCY_METADATA } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { MonthSplit } from "@/features/budget-details/components/month-split";
import { useTranslation } from "@/core/i18n/locale-store";
import { formatAmount } from "@/core/ui/amount-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import { SPACING } from "@/core/ui/theme";

import { toCentime } from "../onboarding-selectors";

/** The month's top and the question under it share this gutter on the boards. */
const HERO_GUTTER = SPACING.lg + SPACING.xs;

interface OnboardingMonthHeroProps {
  income: number;
  charges: number;
  savings: number;
  currency: SupportedCurrency;
  /** The hand note leaning out of the figure: « chaque mois ». */
  note?: string;
}

/**
 * What is left to spend this month, from what the user has answered so far, in
 * the same top as a budget's page: the figure highlighted while the month
 * holds, « À combler » and ochre when it does not, then the two-tone gauge.
 * It follows every keystroke of the steps below it.
 */
export function OnboardingMonthHero({
  income,
  charges,
  savings,
  currency,
  note,
}: OnboardingMonthHeroProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const available = toCentime(income - charges - savings);
  const isShort = available < 0;
  const caption = t(
    isShort ? "budgets.detail.hero.short" : "budgets.detail.hero.available",
  );

  return (
    <View style={styles.hero}>
      <HeroAmount
        value={available}
        currency={currency}
        isHighlighted={!isShort}
        note={isShort ? undefined : note}
        accessibilityLabel={`${caption} ${formatAmount(available, currency)} ${CURRENCY_METADATA[currency].symbol}`}
      />
      <Text style={[styles.caption, { color: theme.colors.onSurfaceVariant }]}>
        {caption}
      </Text>
      <MonthSplit
        expenses={charges}
        savings={savings}
        available={available}
        currency={currency}
        expensesLabel={t("onboarding.hero.charges")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: SPACING.sm,
    paddingHorizontal: HERO_GUTTER,
    paddingTop: SPACING.xl + SPACING.xs,
  },
  caption: { fontSize: 15, lineHeight: 20, marginTop: -SPACING.xs },
});

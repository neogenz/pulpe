import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { HeroAmount } from "@/core/ui/hero-amount";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { SCREEN_PADDING, SPACING, TABULAR_DIGITS } from "@/core/ui/theme";

import type { NetWorthSections } from "../net-worth-sections";

/**
 * Net worth as the figure of the screen, flat on the paper, with what I have
 * and what I owe under it. A negative net reads in the warning ink, never an
 * error red.
 */
export function NetWorthHero({ sections }: { sections: NetWorthSections }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const financial = useFinancialColors();
  const { baseCurrency } = sections;
  const isNegative = sections.net < 0;

  const names = sections.unconverted.map((asset) => asset.name).join(", ");
  const currencies = [
    ...new Set(sections.unconverted.map((asset) => asset.currency)),
  ]
    .sort()
    .join(", ");

  return (
    <View style={styles.hero}>
      <Text
        variant="labelLarge"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("netWorth.net")}
      </Text>
      <HeroAmount value={sections.net} currency={baseCurrency} />
      <View style={styles.sides}>
        {(
          [
            ["netWorth.have", sections.gross],
            ["netWorth.owe", sections.debtsTotal],
          ] as const
        ).map(([label, value]) => (
          <View
            key={label}
            style={styles.side}
            accessible
            accessibilityLabel={`${t(label)} ${formatCurrency(value, baseCurrency)}`}
          >
            <Text
              variant="bodySmall"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {t(label)}
            </Text>
            <Text
              variant="titleMedium"
              numberOfLines={1}
              style={[TABULAR_DIGITS, { color: theme.colors.onSurface }]}
            >
              {formatCurrency(value, baseCurrency)}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.notes}>
        {isNegative && (
          <Text variant="bodyLarge" style={{ color: financial.overBudget }}>
            {t("netWorth.negativeNote")}
          </Text>
        )}
        {sections.hasForeignValues && (
          <Text
            variant="bodySmall"
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {t("netWorth.foreignNote")}
          </Text>
        )}
        {sections.incomplete && sections.unconverted.length > 0 && (
          // Currencies and names only, never an amount.
          <Text variant="bodySmall" style={{ color: theme.colors.error }}>
            {t("netWorth.incompleteNote", { currencies, names })}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.xs,
    gap: SPACING.xs,
  },
  sides: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: SPACING.xl,
    rowGap: SPACING.xs,
    paddingTop: SPACING.sm,
  },
  side: { gap: SPACING.xxs },
  notes: { gap: SPACING.sm, paddingTop: SPACING.sm },
});

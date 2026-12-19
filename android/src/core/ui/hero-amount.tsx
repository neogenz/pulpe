import { CURRENCY_METADATA, type SupportedCurrency } from "pulpe-shared";
import { StyleSheet, Text, View } from "react-native";

import { formatAmount } from "@/core/ui/amount-format";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { useFinancialColors, useHeroColors } from "@/core/ui/scheme-colors";
import { TextHighlight } from "@/core/ui/text-highlight";
import { BRAND_TYPE, TABULAR_DIGITS } from "@/core/ui/theme";

const SIZES = {
  month: {
    figure: BRAND_TYPE.monthFigure,
    cents: BRAND_TYPE.monthCents,
    currency: BRAND_TYPE.monthCurrency,
  },
  balance: {
    figure: BRAND_TYPE.balanceFigure,
    cents: BRAND_TYPE.balanceCents,
    currency: BRAND_TYPE.balanceCurrency,
  },
  entry: {
    figure: BRAND_TYPE.entryAmount,
    cents: BRAND_TYPE.entryCents,
    currency: BRAND_TYPE.entryCurrency,
  },
  home: {
    figure: BRAND_TYPE.homeFigure,
    cents: BRAND_TYPE.homeCents,
    currency: BRAND_TYPE.homeCurrency,
  },
} as const;

/** How far a figure may shrink to stay on one line at a large text size. */
const MINIMUM_SCALE = 0.5;

/** The board prints a deficit with a true minus sign, not a hyphen. */
const MINUS = "−";

interface HeroAmountProps {
  value: number;
  currency: SupportedCurrency;
  size?: keyof typeof SIZES;
  /** The band behind the figure; never drawn on a negative one. */
  isHighlighted?: boolean;
  /** Spoken in place of the figure, which TalkBack would otherwise read in pieces. */
  accessibilityLabel?: string;
}

/**
 * The one figure a screen exists to show: whole part large, cents smaller, the
 * currency after it. A negative figure is ochre, signed, never highlighted:
 * the band says « tout va bien ». Reads once to TalkBack, and follows the
 * « masquer les montants » setting like every amount.
 */
export function HeroAmount({
  value,
  currency,
  size = "month",
  isHighlighted = false,
  accessibilityLabel,
}: HeroAmountProps) {
  useAmountMasking();
  const hero = useHeroColors();
  const financial = useFinancialColors();
  const role = SIZES[size];
  const isNegative = value < 0;
  const shown = formatAmount(value, currency).replace(/^-/, MINUS);
  const centsAt = shown.lastIndexOf(".");
  const whole = centsAt === -1 ? shown : shown.slice(0, centsAt);
  const cents = centsAt === -1 ? "" : shown.slice(centsAt);
  const symbol = CURRENCY_METADATA[currency].symbol;
  const ink = isNegative ? financial.overBudget : hero.ink;

  const figure = (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={MINIMUM_SCALE}
      style={[role.figure, TABULAR_DIGITS, styles.figure, { color: ink }]}
    >
      {whole}
      {cents !== "" && (
        <Text style={[role.cents, { color: ink }]}>{cents}</Text>
      )}
    </Text>
  );

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? `${shown} ${symbol}`}
      style={styles.row}
    >
      {isHighlighted && !isNegative ? (
        <TextHighlight
          fontSize={role.figure.fontSize}
          lineHeight={role.figure.lineHeight}
        >
          {figure}
        </TextHighlight>
      ) : (
        figure
      )}
      <Text
        style={[
          role.currency,
          { color: hero.support },
          styles.currency,
          { marginBottom: Math.round(role.figure.fontSize * BASELINE_RISE_EM) },
        ]}
      >
        {symbol}
      </Text>
    </View>
  );
}

/** How far the figure's baseline stands above the bottom of its line box, in em. */
const BASELINE_RISE_EM = 0.13;

const styles = StyleSheet.create({
  // Baseline alignment is lost inside the highlight's host view, so the currency
  // sits on the figure's baseline by a margin from the line box's bottom.
  row: { flexDirection: "row", alignItems: "flex-end", flexShrink: 1 },
  figure: { includeFontPadding: false },
  currency: { marginLeft: 10 },
});

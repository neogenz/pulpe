import { CURRENCY_METADATA, type SupportedCurrency } from "pulpe-shared";
import { type ReactNode, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";

import { formatAmount } from "@/core/ui/amount-format";
import { useAmountMasking } from "@/core/ui/amount-visibility";
import { ARROW_TIP_INSET, HandArrow, HandNote } from "@/core/ui/hand-marks";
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
/** A highlighted figure stops growing here: past it the shrunk text would no longer fill its band. */
const HIGHLIGHT_MAX_FONT_SCALE = 1.3;

interface HeroAmountProps {
  value: number;
  currency: SupportedCurrency;
  size?: keyof typeof SIZES;
  /** The band behind the figure; never drawn on a negative one. */
  isHighlighted?: boolean;
  /** « pour 9 jours »: written over the figure's right end, its arrow pointing at the currency. */
  note?: string;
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
  note,
  accessibilityLabel,
}: HeroAmountProps) {
  useAmountMasking();
  const hero = useHeroColors();
  const financial = useFinancialColors();
  const role = SIZES[size];
  const isNegative = value < 0;
  const shown = formatAmount(value, currency);
  // Francs print their cents after a point, euros after a comma.
  const centsAt = shown.search(/[.,]\d{2}$/);
  const whole = centsAt === -1 ? shown : shown.slice(0, centsAt);
  const cents = centsAt === -1 ? "" : shown.slice(centsAt);
  const symbol = CURRENCY_METADATA[currency].symbol;
  const ink = isNegative ? financial.overBudget : hero.ink;
  // The Accueil figure draws its cents and its currency in the same secondary ink; the month's keeps them in the figure's.
  const centsInk = size === "home" && !isNegative ? hero.support : ink;

  const hasBand = isHighlighted && !isNegative;
  const figure = (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={hasBand ? HIGHLIGHT_MAX_FONT_SCALE : undefined}
      adjustsFontSizeToFit
      minimumFontScale={MINIMUM_SCALE}
      style={[role.figure, TABULAR_DIGITS, styles.figure, { color: ink }]}
    >
      {whole}
      {cents !== "" && (
        <Text style={[role.cents, { color: centsInk }]}>{cents}</Text>
      )}
    </Text>
  );

  const amount = (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? `${shown} ${symbol}`}
      style={styles.row}
    >
      {hasBand ? (
        <TextHighlight
          fontSize={role.figure.fontSize}
          lineHeight={role.figure.lineHeight}
          maxFontScale={HIGHLIGHT_MAX_FONT_SCALE}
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
  return note === undefined ? (
    amount
  ) : (
    <NotedFigure note={note}>{amount}</NotedFigure>
  );
}

/** Air between the currency and the tip of the arrow. */
const TIP_GAP = 10;
/** How far right of the tip the arrow's tail goes, then the end of the words. */
const TAIL_REACH = 24;
const TEXT_REACH = 68;
/** Beside a long figure, the words end this far before the edge of the page's text. */
const TEXT_INSET = 18;
/** The arrow starts this far below the top of the figure's line, the words just over it. */
const ARROW_DROP = 4;
const ARROW_GAP = 3;
/** Until the figure is measured, the note would show in the wrong place. */
const OFF_SCREEN = -9999;

/**
 * Where the note goes on the row of its figure: the arrow ends just past the
 * currency however many digits there are, and the words follow it, held inside
 * the row when the figure is long. Mirror of `HandNotePlacement` on iOS.
 */
export function notePlacement(
  figureEnd: number,
  rowWidth: number,
  wordsWidth = 0,
) {
  const arrowTip = Math.min(figureEnd + TIP_GAP, rowWidth - TAIL_REACH);
  return {
    arrowTip,
    // Never short of the arrow's tail, which leaves from under the words, nor of
    // their own width: beside a short figure they would start off the screen.
    textEnd: Math.max(
      wordsWidth,
      Math.min(
        arrowTip + TEXT_REACH,
        Math.max(rowWidth - TEXT_INSET, arrowTip + TAIL_REACH),
      ),
    ),
  };
}

function NotedFigure({
  note,
  children,
}: {
  note: string;
  children: ReactNode;
}) {
  const [rowWidth, setRowWidth] = useState(0);
  const [figureEnd, setFigureEnd] = useState(0);
  const [wordsWidth, setWordsWidth] = useState(0);
  const { arrowTip, textEnd } = notePlacement(figureEnd, rowWidth, wordsWidth);
  const isMeasured = rowWidth > 0 && figureEnd > 0;
  const widthOf = (event: LayoutChangeEvent) => event.nativeEvent.layout.width;

  return (
    <View onLayout={(event) => setRowWidth(widthOf(event))}>
      <View
        testID="noted-figure"
        style={styles.noted}
        onLayout={(event) => setFigureEnd(widthOf(event))}
      >
        {children}
      </View>
      <View
        testID="figure-note-words"
        onLayout={(event) => setWordsWidth(widthOf(event))}
        style={[
          styles.noteWords,
          { right: isMeasured ? rowWidth - textEnd : OFF_SCREEN },
        ]}
      >
        <HandNote>{note}</HandNote>
      </View>
      <View
        testID="figure-note-arrow"
        pointerEvents="none"
        style={[
          styles.noteArrow,
          { left: isMeasured ? arrowTip - ARROW_TIP_INSET : OFF_SCREEN },
        ]}
      >
        <HandArrow />
      </View>
    </View>
  );
}

/** How far the figure's baseline stands above the bottom of its line box, in em. */
const BASELINE_RISE_EM = 0.13;

const styles = StyleSheet.create({
  // Baseline alignment is lost inside the highlight's host view, so the currency
  // sits on the figure's baseline by a margin from the line box's bottom.
  row: { flexDirection: "row", alignItems: "flex-end", flexShrink: 1 },
  // The figure gives way, not its currency: a long one would push both off the screen.
  figure: { includeFontPadding: false, flexShrink: 1 },
  currency: { marginLeft: 10 },
  noted: { alignSelf: "flex-start", maxWidth: "100%" },
  // From the figure's top upwards: a larger text size grows away from the figure.
  noteWords: {
    position: "absolute",
    bottom: "100%",
    marginBottom: ARROW_GAP - ARROW_DROP,
  },
  noteArrow: { position: "absolute", top: ARROW_DROP },
});

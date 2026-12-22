import { CURRENCY_METADATA, type SupportedCurrency } from "pulpe-shared";
import { type Ref, useState } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Text, useTheme } from "react-native-paper";

import { translate } from "@/core/i18n/i18n";
import { useTranslation } from "@/core/i18n/locale-store";

import { FieldError } from "./field-error";
import {
  amountCharacters,
  exceedsCents,
  groupThousands,
  parseAmount,
  seedAmountText,
} from "./money";
import { useV2Colors } from "./scheme-colors";
import { BRAND_TYPE, LEGEND_LABEL, RADIUS, SHEET, SPACING } from "./theme";

/** What a sheet holds to focus the field itself (`FormModal`'s `onShow`). */
export type AmountFieldHandle = NativeTextInput;

export function amountFieldAccessibilityLabel(
  t: typeof translate,
  label: string,
  currency: SupportedCurrency,
): string {
  return t("common.amountInCurrency", {
    label,
    currency: t(`common.currencyName${currency}`),
  });
}

/** What one character of Poppins ExtraBold takes, in em, digits being the widest. */
const CHARACTER_EM = 0.62;
/** The currency beside the figure and the gap before it, at the default text size. */
const CURRENCY_RESERVE = 64;
/** The smallest the big figure shrinks to before it would stop being the headline. */
const MINIMUM_FIGURE_SIZE = 28;
/** The cents are drawn at this share of the francs, as on the boards. */
const CENTS_SCALE = 0.56;
const HERO_HIT_SLOP = { top: 24, bottom: 24, left: 48, right: 48 };

/**
 * The size the big figure is drawn at so that « 123456.78 » and its currency
 * stay inside the sheet: the field cannot shrink its own text, so the size is
 * worked out from the number of characters and the room measured.
 */
export function heroFigureSize(
  characters: number,
  room: number,
  fontScale: number,
  largest: number = BRAND_TYPE.entryAmount.fontSize,
): number {
  if (room <= 0) return largest;
  const fits = Math.floor(
    (room - CURRENCY_RESERVE * fontScale) /
      (Math.max(characters, 1) * CHARACTER_EM * fontScale),
  );
  return Math.max(MINIMUM_FIGURE_SIZE, Math.min(largest, fits));
}

/** The marker is invisible: it only makes the children differ, see `onChangeText`. */
function heroFigure(
  text: string,
  size: number,
  echo: number,
  centsScale: number,
) {
  const point = text.search(/[.,]/);
  return (
    <NativeText>
      {point === -1 ? text : text.slice(0, point)}
      {point !== -1 && (
        <NativeText
          style={{
            fontSize: Math.round(size * centsScale),
            letterSpacing: -0.04 * size * centsScale,
          }}
        >
          {text.slice(point)}
        </NativeText>
      )}
      {echo % 2 === 1 && "\u200b"}
    </NativeText>
  );
}

interface AmountFieldProps {
  label: string;
  placeholder?: string;
  amount: number | null;
  currency: SupportedCurrency;
  onChange: (amount: number | null) => void;
  autoFocus?: boolean;
  /**
   * `hero` is the one amount of a sheet: a big figure alone and centred, its
   * currency and caret beside it. `row` is one of several amounts of a form: its
   * label at the left of a line, the figure bare at the right. Neither is framed.
   * `inline` is a `row` with no card of its own and no currency, for a line inside a `FormCard` whose hero already names it.
   * `display` is the figure of an onboarding step: the month's size, flush left under the question.
   */
  variant?: "hero" | "display" | "row" | "inline";
  /** The line under a hero figure: « prévus en novembre · avant 600 ». */
  caption?: string;
  /** Why the amount is refused, shown once the field has been left or typed in. */
  error?: string;
  ref?: Ref<AmountFieldHandle>;
}

/**
 * An amount, typed.
 *
 * The text is local state and the number goes to the store, rather than the
 * field re-rendering its own text from the store: a controlled numeric field
 * erases the decimal separator the moment it is typed, because "12," parses
 * back to 12 and renders as "12".
 */
export function AmountField({
  label,
  placeholder,
  amount,
  currency,
  onChange,
  autoFocus = false,
  variant = "row",
  caption,
  error,
  ref,
}: AmountFieldProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const v2 = useV2Colors();
  const fontScale = useWindowDimensions().fontScale;
  const [text, setText] = useState(() => seedAmountText(amount));
  const [room, setRoom] = useState(0);
  const [isTouched, setTouched] = useState(false);
  const [echo, setEcho] = useState(0);
  const [figureWidth, setFigureWidth] = useState<number | null>(null);
  const isDisplay = variant === "display";
  const isHero = variant === "hero" || isDisplay;
  const figureRole = isDisplay
    ? BRAND_TYPE.monthFigure
    : BRAND_TYPE.entryAmount;
  const currencyRole = isDisplay
    ? BRAND_TYPE.monthCurrency
    : BRAND_TYPE.entryCurrency;
  const centsScale = isDisplay
    ? BRAND_TYPE.monthCents.fontSize / BRAND_TYPE.monthFigure.fontSize
    : CENTS_SCALE;
  const isInline = variant === "inline";
  const shownText = groupThousands(text);
  const zero = placeholder ?? "0";
  const isEmpty = shownText === "";
  const figureSize = heroFigureSize(
    shownText.length,
    room,
    fontScale,
    figureRole.fontSize,
  );
  const symbol = CURRENCY_METADATA[currency].symbol;
  const shownError =
    error !== undefined && (isTouched || (parseAmount(text) ?? 0) >= 1)
      ? error
      : undefined;

  const input = (
    <NativeTextInput
      ref={ref}
      // A hero figure is drawn in two sizes, which only text children can do;
      // a native field cannot take both a value and children.
      value={isHero ? undefined : isInline ? shownText : text}
      onChangeText={(typed) => {
        const next = amountCharacters(typed);
        const accepted = exceedsCents(next) ? text : next;
        if (accepted === text) {
          // The native field already took the refused key and React sees no
          // change to push back: a changed child makes it write the figure again.
          if (isHero) setEcho((count) => count + 1);
          return;
        }
        setText(accepted);
        onChange(parseAmount(accepted));
      }}
      onBlur={() => setTouched(true)}
      keyboardType="decimal-pad"
      autoFocus={autoFocus}
      // The grey zero says what the field wants; a hint word would be read as an amount.
      // A hero draws its own zero: Android sets a hint on another baseline than
      // the figure, so the currency sat lower than an empty amount.
      placeholder={isHero ? undefined : zero}
      placeholderTextColor={v2.ink3}
      cursorColor={theme.colors.primary}
      selectionColor={theme.colors.primary}
      accessibilityLabel={amountFieldAccessibilityLabel(t, label, currency)}
      testID={isHero ? "amount-field-hero" : undefined}
      // An empty figure is a thin caret: the finger gets the whole line.
      hitSlop={isHero ? HERO_HIT_SLOP : undefined}
      style={[
        isHero
          ? [
              figureRole,
              {
                fontSize: figureSize,
                lineHeight: Math.round(
                  (figureSize * figureRole.lineHeight) / figureRole.fontSize,
                ),
              },
              styles.heroInput,
              isEmpty ? styles.overZero : styles.inLine,
              figureWidth !== null && { width: Math.ceil(figureWidth) + 2 },
            ]
          : [BRAND_TYPE.rowEntry, styles.rowInput],
        { color: theme.colors.onSurface },
      ]}
    >
      {isHero ? heroFigure(shownText, figureSize, echo, centsScale) : undefined}
    </NativeTextInput>
  );

  if (!isHero) {
    return (
      <View>
        <View
          style={[
            styles.row,
            !isInline && {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.outlineVariant,
              paddingHorizontal: SPACING.md - 2,
              borderRadius: RADIUS.formCard,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <Text
            variant="bodyLarge"
            style={styles.rowLabel}
            importantForAccessibility="no"
          >
            {label}
          </Text>
          {input}
          {!isInline && (
            <Text
              style={[styles.rowSymbol, { color: v2.ink3 }]}
              importantForAccessibility="no"
            >
              {symbol}
            </Text>
          )}
        </View>
        {shownError !== undefined && (
          <FieldError visible>{shownError}</FieldError>
        )}
      </View>
    );
  }

  return (
    <View
      style={[styles.hero, isDisplay && styles.display]}
      onLayout={(event: LayoutChangeEvent) =>
        setRoom(event.nativeEvent.layout.width)
      }
    >
      <View style={styles.figureLine}>
        {/* Android sizes the field from the text it held before a thousands
            separator was added, which cuts the first digit: the width comes
            from this copy of the figure instead. Out of sight while there is an
            amount, it is the grey zero of an empty field. */}
        <NativeText
          testID="amount-field-probe"
          importantForAccessibility="no-hide-descendants"
          onLayout={(event: LayoutChangeEvent) =>
            setFigureWidth(event.nativeEvent.layout.width)
          }
          style={[
            figureRole,
            {
              fontSize: figureSize,
              lineHeight: Math.round(
                (figureSize * figureRole.lineHeight) / figureRole.fontSize,
              ),
            },
            isEmpty ? [styles.inLine, { color: v2.ink3 }] : styles.figureProbe,
          ]}
        >
          {heroFigure(isEmpty ? zero : shownText, figureSize, 0, centsScale)}
        </NativeText>
        {input}
        <Text
          style={[
            currencyRole,
            styles.currency,
            { color: theme.colors.onSurfaceVariant },
          ]}
          importantForAccessibility="no"
        >
          {symbol}
        </Text>
      </View>
      {caption !== undefined && (
        <Text style={[LEGEND_LABEL, { color: theme.colors.onSurfaceVariant }]}>
          {caption}
        </Text>
      )}
      {shownError !== undefined && (
        <FieldError visible>{shownError}</FieldError>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: SPACING.xxs },
  display: { alignItems: "flex-start" },
  figureLine: { flexDirection: "row", alignItems: "baseline" },
  // No frame, no padding: the caret and the figure are the whole field.
  heroInput: { padding: 0, margin: 0, includeFontPadding: false, minWidth: 40 },
  currency: { marginLeft: 5 },
  overZero: { position: "absolute", left: 0, top: 0 },
  inLine: { position: "relative", left: 0, top: 0 },
  // Off screen, not a transparent colour: Android reads a fully transparent text
  // colour as unset and draws it in black. It still lays out, which is all the
  // probe is for.
  figureProbe: { position: "absolute", left: -10000 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: SHEET.rowHeight,
  },
  rowLabel: { flexShrink: 1 },
  rowInput: {
    flex: 1,
    minWidth: 80,
    textAlign: "right",
    padding: 0,
    margin: 0,
    minHeight: 48,
  },
  rowSymbol: { fontSize: 15 },
});

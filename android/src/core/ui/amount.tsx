import type { ReactNode } from "react";
import {
  type StyleProp,
  type TextStyle,
  useWindowDimensions,
} from "react-native";
import { Text, useTheme } from "react-native-paper";

import { BRAND_TYPE, TABULAR_DIGITS } from "@/core/ui/theme";
import { useFinancialColors } from "@/core/ui/scheme-colors";

/**
 * How loudly an amount speaks, which is a question about the screen and not
 * about the number. The app used to answer it seven ways — `titleMedium`,
 * `bodyLarge`, `bodyMedium`, `bodySmall`, `labelLarge`, `labelMedium`,
 * `labelSmall` — so the same 340 CHF changed weight between two screens that
 * were showing it for the same reason, and the eye re-learned the hierarchy at
 * every surface.
 *
 * `hero` is the one number a screen exists to show. `row` is an amount in a
 * list, the majority case. `meta` is an amount that qualifies another one. The
 * hero takes Paper's display variant, which is already Poppins ExtraBold; the
 * other two are Poppins Bold roles of their own.
 */
const SIZES = {
  hero: "displaySmall",
  row: BRAND_TYPE.rowAmount,
  meta: BRAND_TYPE.legendFigure,
} as const;

/**
 * How far a hero may shrink before it stops being one. Left unsaid, Android
 * shrinks to a 4 dp floor — small enough to fit any amount, and far too small to
 * read one.
 */
const HERO_MINIMUM_SCALE = 0.6;

/**
 * What the amount *is*, not what colour to paint it. `neutral` is ink, for an
 * amount whose sign is the whole story; `muted` steps back without dimming,
 * for a figure that qualifies the one beside it.
 */
type Tone = "neutral" | "muted" | "overBudget";

interface AmountProps {
  /** The formatted amount. Formatting stays with the formatters, and so does masking. */
  children: ReactNode;
  size: keyof typeof SIZES;
  tone?: Tone;
  numberOfLines?: number;
  /** What a screen reader says when the printed amount leaves its currency out. */
  accessibilityLabel?: string;
  /** Caps how far a large system font grows the amount: for the sample figures of an illustration. */
  maxFontSizeMultiplier?: number;
  style?: StyleProp<TextStyle>;
}

/**
 * An amount, in one of three voices, with its financial accent already applied.
 * `style` is for layout — a margin, an alignment — and
 * not for taking the typography back.
 */
export function Amount({
  children,
  size,
  tone = "neutral",
  numberOfLines,
  accessibilityLabel,
  maxFontSizeMultiplier,
  style,
}: AmountProps) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const color =
    tone === "neutral"
      ? theme.colors.onSurface
      : tone === "muted"
        ? theme.colors.onSurfaceVariant
        : financial[tone];
  // A hero is one line that shrinks to fit, always: it is the largest type on
  // the screen, and the one amount big enough to wrap is a seven-figure balance
  // — the moment the screen can least afford to reflow around it.
  //
  // It shrinks against the width it is *given*, though. A hero in a row whose
  // siblings cannot yield measures at its natural width, finds nothing to shrink
  // into, and — because Android turns the ellipsis off while autosizing — runs
  // straight out of its card. Whoever places a hero owes it a bounded width.
  const isHero = size === "hero";
  // In enlarged text, the narrow column of a list would break the number itself,
  // « +1’234.5 / 0 CHF »: the row shrinks too. Never at the default size, where
  // Android's fitting trims a few percent off a figure that already fits.
  const isEnlarged = useWindowDimensions().fontScale > 1;
  const shrinks =
    isHero || (size === "row" && isEnlarged && (numberOfLines ?? 1) === 1);
  const role = SIZES[size];

  return (
    <Text
      variant={typeof role === "string" ? role : undefined}
      accessibilityLabel={accessibilityLabel}
      numberOfLines={shrinks ? 1 : numberOfLines}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      adjustsFontSizeToFit={shrinks}
      minimumFontScale={isHero ? HERO_MINIMUM_SCALE : undefined}
      style={[
        TABULAR_DIGITS,
        typeof role === "string" ? undefined : role,
        { color },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

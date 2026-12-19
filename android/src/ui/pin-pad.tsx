import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { memo, useCallback } from "react";
import {
  PixelRatio,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useTheme } from "react-native-paper";

import { hapticSelection } from "@/core/ui/haptics";
import { useTranslation } from "@/core/i18n/locale-store";
import { useRipple } from "@/core/ui/ripple";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  EMPHASIS,
  PIN_PAD,
  RADIUS,
  SPACING,
} from "@/core/ui/theme";

export const PIN_LENGTH = 4;

/** The glyph of the delete key, as the boards draw it. */
const GLYPH_SIZE = 28;
/**
 * What the rest of a code screen takes from the window's height (status bar,
 * « Se déconnecter », title, dots, message, footer), measured on the boards
 * at the system's text size, and what each extra tenth of text size adds.
 */
const SCREEN_RESERVED = 484;
const RESERVED_PER_FONT_SCALE = 200;
const MIN_KEY = 52;

/**
 * The key's size and the gaps between keys: the boards' 78, shrunk on a screen
 * too short to hold the pad and the text around it, so the keys stay on screen
 * at a large text size instead of scrolling under the finger.
 */
export function padMetrics(windowHeight: number, fontScale: number) {
  const room =
    windowHeight -
    SCREEN_RESERVED -
    RESERVED_PER_FONT_SCALE * Math.max(0, fontScale - 1);
  const rowGapAt = (key: number) =>
    Math.round((key * PIN_PAD.rowGap) / PIN_PAD.key);
  const fitted = Math.floor((room - 3 * PIN_PAD.rowGap) / 4);
  const key = Math.max(MIN_KEY, Math.min(PIN_PAD.key, fitted));
  return {
    key,
    rowGap: rowGapAt(key),
    columnGap: Math.round((key * PIN_PAD.columnGap) / PIN_PAD.key),
  };
}
/**
 * Reserved so the numpad does not jump when a message appears under the dots.
 * A floor and not a height: Paper sets no `maxFontSizeMultiplier`, so at the
 * system's 200% the 12sp line grows past 20dp and a fixed box would clip the
 * only thing telling someone their code was wrong.
 */
const MESSAGE_MIN_HEIGHT = 22;

type PadKey = { digit: string } | { action: "backspace" } | { action: "blank" };

const PAD_KEYS: PadKey[] = [
  ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => ({ digit })),
  { action: "blank" },
  { digit: "0" },
  { action: "backspace" },
];

interface PinDotsProps {
  filled: number;
  hasError: boolean;
}

/**
 * The dots give progress feedback without echoing the digits themselves.
 */
const PinDots = memo(function PinDots({ filled, hasError }: PinDotsProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  const { t } = useTranslation();

  return (
    <View
      style={styles.dots}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("vault.pinProgress", {
        filled,
        total: PIN_LENGTH,
      })}
    >
      {Array.from({ length: PIN_LENGTH }, (_, index) => (
        <View
          key={index}
          style={[
            styles.dot,
            // A wrong code empties the dots and rings them in red.
            hasError
              ? { borderColor: financial.destructive }
              : index < filled
                ? {
                    backgroundColor: theme.colors.onSurface,
                    borderColor: theme.colors.onSurface,
                  }
                : { borderColor: v2.pointRing },
          ]}
        />
      ))}
    </View>
  );
});

interface PinPadProps {
  value: string;
  onChange: (next: string) => void;
  /** Shown under the dots, which empty and ring themselves in red with it. */
  errorMessage?: string | null;
  isDisabled?: boolean;
  /** Rendered in the blank slot next to the zero — the biometric affordance. */
  accessory?: React.ReactNode;
}

export function PinPad({
  value,
  onChange,
  errorMessage = null,
  isDisabled = false,
  accessory,
}: PinPadProps) {
  const theme = useTheme();
  const financial = useFinancialColors();
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const {
    key: keySize,
    rowGap,
    columnGap,
  } = padMetrics(height, PixelRatio.getFontScale());
  const ripple = useRipple({ radius: keySize / 2 });
  const hasError = errorMessage !== null;

  const press = useCallback(
    (key: PadKey) => {
      if (isDisabled) return;
      hapticSelection();

      if ("digit" in key) {
        if (value.length >= PIN_LENGTH) return;
        onChange(value + key.digit);
        return;
      }
      if (key.action === "backspace") onChange(value.slice(0, -1));
    },
    [isDisabled, onChange, value],
  );

  const keyBox = { width: keySize, height: keySize };

  return (
    <View style={styles.container}>
      <View style={styles.status}>
        <PinDots filled={value.length} hasError={hasError} />
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.message, { color: financial.destructive }]}
        >
          {errorMessage ?? ""}
        </Text>
      </View>

      <View
        style={[
          styles.grid,
          { width: keySize * 3 + columnGap * 2, columnGap, rowGap },
        ]}
      >
        {PAD_KEYS.map((key, index) => {
          if ("action" in key && key.action === "blank") {
            return (
              <View key={index} style={[styles.key, keyBox]}>
                {accessory}
              </View>
            );
          }

          const isBackspace = "action" in key;
          return (
            <Pressable
              key={index}
              onPress={() => press(key)}
              disabled={isDisabled}
              android_ripple={ripple}
              accessibilityRole="button"
              accessibilityLabel={isBackspace ? t("common.delete") : key.digit}
              style={[
                styles.key,
                keyBox,
                // The delete key is a glyph on the paper, the digits are
                // white discs that lift off it.
                !isBackspace && {
                  backgroundColor: theme.colors.surface,
                  elevation: 3,
                },
                { opacity: isDisabled ? EMPHASIS.disabled : 1 },
              ]}
            >
              {isBackspace ? (
                <MaterialCommunityIcons
                  name="backspace-outline"
                  size={GLYPH_SIZE}
                  color={theme.colors.onSurfaceVariant}
                />
              ) : (
                <Text
                  style={[BRAND_TYPE.pinKey, { color: theme.colors.onSurface }]}
                >
                  {key.digit}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "center", gap: SPACING.lg - 2 },
  status: { alignItems: "center", gap: SPACING.sm + SPACING.xs },
  message: {
    minHeight: MESSAGE_MIN_HEIGHT,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },
  dots: { flexDirection: "row", gap: PIN_PAD.dotGap },
  dot: {
    width: PIN_PAD.dot,
    height: PIN_PAD.dot,
    borderRadius: PIN_PAD.dot / 2,
    borderWidth: PIN_PAD.dotBorder,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
  key: {
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

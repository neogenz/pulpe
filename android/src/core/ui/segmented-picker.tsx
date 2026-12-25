import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Icon, Text, useTheme } from "react-native-paper";

import { hapticSelection } from "@/core/ui/haptics";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  EMPHASIS,
  ICON_SIZE,
  RADIUS,
  SPACING,
  TOUCH_TARGET,
} from "@/core/ui/theme";

interface Segment<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
  testID?: string;
}

interface SegmentedPickerProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  buttons: readonly Segment<T>[];
  accessibilityLabel?: string;
}

// From Android's 1.3 text size, three German labels behind their check no longer fit a 360 dp phone,
// and Android shrinks text with no floor: the segments stack before a label has to shrink. The
// threshold sits below 1.3 because Android hands that size over as the float 1.2999999…
const STACKED_FONT_SCALE = 1.25;

// « 2026 » or « CHF »: up to three of them share a line at any text size, and stacking the years
// pushed the current month out of the budget list's first screen.
const SHORT_LABEL_LENGTH = 4;
const MAX_SHORT_SEGMENTS = 3;

/**
 * A choice among two or three, on the V2 board: a recessed capsule track and a
 * white capsule under the one in force — `SegmentedPicker` on iOS. Takes the
 * props of Paper's `SegmentedButtons`, which it replaces. At large font sizes the
 * segments stack, one per line as on iOS, so a label is never cut mid-word; a few
 * short labels stay side by side.
 */
export function SegmentedPicker<T extends string>({
  value,
  onValueChange,
  buttons,
  accessibilityLabel,
}: SegmentedPickerProps<T>) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const fontScale = useWindowDimensions().fontScale;
  const fitsOneLine =
    buttons.length <= MAX_SHORT_SEGMENTS &&
    buttons.every(({ label }) => label.length <= SHORT_LABEL_LENGTH);
  const isStacked = fontScale >= STACKED_FONT_SCALE && !fitsOneLine;
  // The check grows with the text, as the iOS symbol does.
  const checkSize = Math.round(ICON_SIZE.sm * fontScale);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        isStacked && styles.stackedTrack,
        { backgroundColor: v2.sunk },
      ]}
    >
      {buttons.map((segment) => {
        const isSelected = segment.value === value;
        const isDisabled = segment.disabled === true;
        const color = isSelected
          ? theme.colors.onSurface
          : theme.colors.onSurfaceVariant;
        return (
          <Pressable
            key={segment.value}
            testID={segment.testID}
            disabled={isDisabled}
            onPress={() => {
              if (isSelected) return;
              hapticSelection();
              onValueChange(segment.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={segment.label}
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            android_ripple={{ color: v2.line2, borderless: false }}
            // Stacked segments touch: a slop would let one segment take the taps of its neighbour.
            hitSlop={
              isStacked ? undefined : { top: SPACING.xs, bottom: SPACING.xs }
            }
            style={[
              styles.segment,
              isStacked && styles.stackedSegment,
              isSelected && { backgroundColor: v2.segmentOn, elevation: 1 },
              isDisabled && { opacity: EMPHASIS.disabled },
            ]}
          >
            <View style={styles.content}>
              {/* The check marks the choice without colour; its place is kept on every segment so a
                  label never moves or rewraps when the choice changes. Paper hides the icon from
                  TalkBack, which already says "checked". */}
              <View style={{ width: checkSize, height: checkSize }}>
                {isSelected && (
                  <Icon
                    testID="segmented-picker-check"
                    source="check"
                    size={checkSize}
                    color={color}
                  />
                )}
              </View>
              <Text
                numberOfLines={isStacked ? undefined : 1}
                adjustsFontSizeToFit={!isStacked}
                minimumFontScale={0.8}
                style={[styles.label, { color }]}
              >
                {segment.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: 3,
    borderRadius: RADIUS.full,
  },
  stackedTrack: { flexDirection: "column", borderRadius: RADIUS.card },
  // Each segment starts from its own label: equal shares would shrink « Chaque mois » beside « Une fois ».
  segment: {
    flexGrow: 1,
    flexShrink: 1,
    minHeight: TOUCH_TARGET - SPACING.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  stackedSegment: {
    flexGrow: 0,
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.card - SPACING.xs,
  },
  content: { flexDirection: "row", alignItems: "center", gap: SPACING.xxs },
  label: {
    flexShrink: 1,
    textAlign: "center",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
  },
});

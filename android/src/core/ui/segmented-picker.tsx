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
  /**
   * Drawn on a recessed card, which already has the track's colour: the track
   * turns into an outline, each segment a full 48dp target, and the chosen one
   * takes the selected-chip fill, which still reads on the dark card.
   */
  isOnCard?: boolean;
}

// From Android's 1.3 text size, three German labels behind their check no longer fit a 360 dp phone,
// and Android shrinks text with no floor: the segments stack before a label has to shrink. The
// threshold sits below 1.3 because Android hands that size over as the float 1.2999999…
const STACKED_FONT_SCALE = 1.25;

/**
 * A choice among two or three, on the V2 board: a recessed capsule track and a
 * white capsule under the one in force — `SegmentedPicker` on iOS. Takes the
 * props of Paper's `SegmentedButtons`, which it replaces. At large font sizes the
 * segments stack, one per line as on iOS, so a label is never cut mid-word.
 */
export function SegmentedPicker<T extends string>({
  value,
  onValueChange,
  buttons,
  accessibilityLabel,
  isOnCard = false,
}: SegmentedPickerProps<T>) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const fontScale = useWindowDimensions().fontScale;
  const isStacked = fontScale >= STACKED_FONT_SCALE;
  // The check grows with the text, as the iOS symbol does.
  const checkSize = Math.round(ICON_SIZE.sm * fontScale);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        isStacked && styles.stackedTrack,
        isOnCard
          ? { ...styles.outlined, borderColor: theme.colors.outline }
          : { backgroundColor: v2.sunk },
      ]}
    >
      {buttons.map((segment) => {
        const isSelected = segment.value === value;
        const isDisabled = segment.disabled === true;
        const color = !isSelected
          ? theme.colors.onSurfaceVariant
          : isOnCard
            ? theme.colors.onSecondaryContainer
            : theme.colors.onSurface;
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
              isOnCard && styles.fullTarget,
              isSelected &&
                (isOnCard
                  ? { backgroundColor: theme.colors.secondaryContainer }
                  : {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.outline,
                      elevation: 1,
                    }),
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
                variant="labelLarge"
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
    padding: SPACING.xs,
    borderRadius: RADIUS.full,
  },
  stackedTrack: { flexDirection: "column", borderRadius: RADIUS.card },
  outlined: { borderWidth: 1 },
  segment: {
    flex: 1,
    minHeight: TOUCH_TARGET - SPACING.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  stackedSegment: {
    flex: 0,
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.card - SPACING.xs,
  },
  fullTarget: { minHeight: TOUCH_TARGET },
  content: { flexDirection: "row", alignItems: "center", gap: SPACING.xxs },
  label: { flexShrink: 1, textAlign: "center" },
});

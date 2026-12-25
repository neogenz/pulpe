import { Children, Fragment, isValidElement, type ReactNode } from "react";
import {
  type AccessibilityState,
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Text, useTheme } from "react-native-paper";

import { useRipple } from "@/core/ui/ripple";
import {
  useCardSurface,
  useFinancialColors,
  useV2Colors,
} from "@/core/ui/scheme-colors";
import {
  ACCESSIBLE_FONT_SCALE,
  EMPHASIS,
  ICON_SIZE,
  RADIUS,
  ROW,
  SPACING,
} from "@/core/ui/theme";

/** Between the disc, the text and the amount. */
const ROW_GAP = SPACING.sm + SPACING.xs;

interface LedgerCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Where the hairline between rows starts. Under the text column by default;
   * a list whose rows open on their name rather than a disc starts it there.
   */
  dividerInset?: number;
}

/**
 * The One Ledger Rule: every list is one card, its rows separated by hairlines
 * that start after the disc column — never a run of separate cards, which made
 * a month of twenty lines read as twenty unrelated objects. `pulpeRowCard()` on
 * iOS.
 */
export function LedgerCard({
  children,
  style,
  testID,
  dividerInset,
}: LedgerCardProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();
  const rows = Children.toArray(children).filter(isValidElement);

  return (
    <View testID={testID} style={[styles.card, cardSurface, style]}>
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 && (
            <View
              style={[
                styles.divider,
                { backgroundColor: theme.colors.outlineVariant },
                dividerInset !== undefined && { marginLeft: dividerInset },
              ]}
            />
          )}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

interface LedgerRowProps {
  /** A 36dp disc: what the row is, before the eye reaches the words. */
  leading?: ReactNode;
  title: string;
  /** The whole title on as many lines as it needs, where a cut name misleads. */
  wrapsTitle?: boolean;
  /** One quiet line under the title. */
  subtitle?: ReactNode;
  /** The amount column. */
  trailing?: ReactNode;
  /** The disclosure mark of a row that opens a page, as the boards draw it. */
  hasChevron?: boolean;
  /** A row that deletes: its title is the one place true red is allowed. */
  isDestructive?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Mid-request: the row steps back until the server answers. */
  isPending?: boolean;
  /** Not possible yet: only the title fades, the subtitle says what would lift it. */
  isUnavailable?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** For a row that is a choice: selected, or disabled when locked. */
  accessibilityState?: AccessibilityState;
  testID?: string;
}

/**
 * A row that opens something ripples under the finger, and may carry the
 * boards' chevron (`hasChevron`).
 */
export function LedgerRow({
  leading,
  title,
  wrapsTitle = false,
  subtitle,
  trailing,
  hasChevron = false,
  isDestructive = false,
  onPress,
  onLongPress,
  isPending = false,
  isUnavailable = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState = isUnavailable ? { disabled: true } : undefined,
  testID,
}: LedgerRowProps) {
  const theme = useTheme();
  const ripple = useRipple();
  const v2 = useV2Colors();
  const financial = useFinancialColors();
  // Side by side, a large text breaks the words and the amount: the amount goes under them.
  const stacks = useWindowDimensions().fontScale >= ACCESSIBLE_FONT_SCALE;
  const amount = trailing !== undefined && (
    <View style={stacks ? styles.stackedTrailing : styles.trailing}>
      {trailing}
    </View>
  );

  const body = (
    <>
      {leading !== undefined && <View style={styles.leading}>{leading}</View>}
      <View style={styles.text}>
        <Text
          variant="titleMedium"
          numberOfLines={wrapsTitle || stacks ? undefined : 1}
          style={{
            color: isDestructive
              ? financial.destructive
              : theme.colors.onSurface,
            opacity: isUnavailable ? EMPHASIS.disabled : 1,
          }}
        >
          {title}
        </Text>
        {typeof subtitle === "string" ? (
          <Text
            variant="bodyMedium"
            numberOfLines={stacks ? undefined : 2}
            style={{ color: theme.colors.onSurfaceVariant }}
          >
            {subtitle}
          </Text>
        ) : (
          subtitle
        )}
        {stacks && amount}
      </View>
      {!stacks && amount}
      {hasChevron && (
        <MaterialCommunityIcons
          name="chevron-right"
          size={ICON_SIZE.lg}
          color={v2.ink3}
          importantForAccessibility="no"
          style={styles.chevron}
        />
      )}
    </>
  );

  if (onPress === undefined && onLongPress === undefined) {
    return (
      <View
        testID={testID}
        style={[styles.row, isPending && styles.pending]}
        accessible={
          accessibilityLabel !== undefined || accessibilityState !== undefined
        }
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
      >
        {body}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={accessibilityState}
      style={[styles.row, isPending && styles.pending]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.card,
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    // Under the text column, not the disc: the disc column runs uninterrupted.
    marginLeft: SPACING.md + ROW.disc + ROW_GAP,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: ROW_GAP,
    minHeight: ROW.minHeight,
    paddingVertical: ROW_GAP,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.md,
  },
  leading: { width: ROW.disc, alignItems: "center" },
  text: { flex: 1, gap: SPACING.xxs },
  trailing: { alignItems: "flex-end", flexShrink: 0, maxWidth: "45%" },
  stackedTrailing: { alignItems: "flex-start" },
  // Pulled into the row's padding: the mark ends where the amounts above it end.
  chevron: { marginRight: -SPACING.xs, marginLeft: -SPACING.sm },
  pending: { opacity: EMPHASIS.pending },
  segment: {
    marginHorizontal: SPACING.md,
    overflow: "hidden",
  },
  segmentFirst: {
    borderTopLeftRadius: RADIUS.card,
    borderTopRightRadius: RADIUS.card,
  },
  segmentLast: {
    borderBottomLeftRadius: RADIUS.card,
    borderBottomRightRadius: RADIUS.card,
  },
});

interface LedgerSegmentProps {
  children: ReactNode;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * One row's share of a ledger card, for a virtualized list that cannot wrap a
 * whole section in one view: the first segment carries the card's top corners,
 * the last its bottom ones, and every other one the hairline above it. Laid end
 * to end, they draw exactly the card `LedgerCard` draws in one piece.
 */
export function LedgerSegment({
  children,
  isFirst,
  isLast,
}: LedgerSegmentProps) {
  const theme = useTheme();
  const cardSurface = useCardSurface();

  return (
    <View
      style={[
        styles.segment,
        cardSurface,
        // The dark edge runs around the whole card, never between two rows. Both
        // widths are always given, for the reason `useCardSurface` states.
        {
          borderTopWidth: isFirst ? cardSurface.borderWidth : 0,
          borderBottomWidth: isLast ? cardSurface.borderWidth : 0,
        },
        isFirst && styles.segmentFirst,
        isLast && styles.segmentLast,
      ]}
    >
      {!isFirst && (
        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.outlineVariant },
          ]}
        />
      )}
      {children}
    </View>
  );
}

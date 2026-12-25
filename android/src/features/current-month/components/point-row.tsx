import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { Amount } from "@/core/ui/amount";
import { useRipple } from "@/core/ui/ripple";
import { StateChip } from "@/core/ui/state-chip";
import { useFinancialColors, useV2Colors } from "@/core/ui/scheme-colors";
import { ICON_SIZE, ROW, SPACING, TOUCH_TARGET } from "@/core/ui/theme";
import { PointCircle } from "@/features/budget-details/components/point-circle";

interface PointRowProps {
  title: string;
  subtitle?: string;
  /** A small pill under the name instead of a subtitle: « Imprévu ». */
  badge?: string;
  /** The subtitle is an overrun: it takes the drift ink. */
  isOverrun?: boolean;
  /** Already formatted, without its currency: a row says it once, on the page. */
  amount: string;
  /** The amount with its currency, for a screen reader. */
  amountLabel?: string;
  /** An income keeps its `+`: the empty circle no longer tells it from an outflow. */
  isIncome?: boolean;
  isPointed: boolean;
  isSyncing: boolean;
  /** The pages that list rows draw the disclosure mark; the home does not. */
  hasChevron?: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

/**
 * One row of the home's three lists — « À faire », « Derniers mouvements » and
 * the two pages: the circle points, the rest of the row opens. `PointRow` and
 * `MovementRow` on iOS.
 */
export function PointRow({
  title,
  subtitle,
  badge,
  isOverrun = false,
  amount,
  amountLabel,
  isIncome = false,
  isPointed,
  isSyncing,
  hasChevron = false,
  onToggle,
  onOpen,
}: PointRowProps) {
  const v2 = useV2Colors();
  const theme = useTheme();
  const ripple = useRipple();
  const financial = useFinancialColors();

  return (
    <View style={styles.row}>
      <PointCircle
        isChecked={isPointed}
        isSyncing={isSyncing}
        label={title}
        onToggle={onToggle}
      />
      <Pressable
        style={styles.open}
        onPress={onOpen}
        android_ripple={ripple}
        accessibilityRole="button"
      >
        <View style={styles.text}>
          <Text
            variant="titleMedium"
            numberOfLines={1}
            style={{ color: theme.colors.onSurface }}
          >
            {title}
          </Text>
          {badge !== undefined && (
            <StateChip tint={theme.colors.onSurfaceVariant}>{badge}</StateChip>
          )}
          {subtitle !== undefined && (
            <Text
              variant="bodySmall"
              numberOfLines={1}
              style={{
                color: isOverrun
                  ? financial.overBudget
                  : theme.colors.onSurfaceVariant,
              }}
            >
              {subtitle}
            </Text>
          )}
        </View>
        <Amount size="row" numberOfLines={1} accessibilityLabel={amountLabel}>
          {isIncome ? `+${amount}` : amount}
        </Amount>
        {hasChevron && (
          <MaterialCommunityIcons
            name="chevron-right"
            size={ICON_SIZE.lg}
            color={v2.ink3}
            importantForAccessibility="no"
            style={styles.chevron}
          />
        )}
      </Pressable>
    </View>
  );
}

/**
 * Centres the point circle on the 36dp disc column a `LedgerRow` keeps, so the
 * text and the dividers stay on its rail: (48 − 36) / 2, whatever the circle's size.
 */
const TARGET_INSET = (TOUCH_TARGET - ROW.disc) / 2;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: ROW.minHeight,
    paddingLeft: SPACING.md - TARGET_INSET,
  },
  open: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: ROW.minHeight,
    paddingVertical: SPACING.sm,
    paddingRight: SPACING.md,
    paddingLeft: SPACING.xs,
  },
  text: { flex: 1, gap: SPACING.xxs },
  chevron: { marginRight: -SPACING.xs, marginLeft: -SPACING.xs },
});

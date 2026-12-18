import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SupportedCurrency, Transaction } from "pulpe-shared";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { hapticCommit } from "@/core/ui/haptics";
import { useFinancialColors } from "@/core/ui/scheme-colors";
import { formatAmount, formatCurrency } from "@/core/ui/amount-format";
import { formatRelativeDay } from "@/core/ui/date-format";
import { useRipple } from "@/core/ui/ripple";
import {
  BRAND_TYPE,
  ICON_SIZE,
  ROW,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";

import { PointCircle } from "./point-circle";
import { SwipeToPoint } from "./swipe-to-point";

const KIND_ACCENTS = {
  income: "income",
  expense: "expense",
  saving: "savings",
} as const;

interface TransactionRowProps {
  transaction: Transaction;
  currency: SupportedCurrency;
  isSyncing: boolean;
  tagSummary: string | null;
  /** The envelope the operation is allocated to; absent for a free one. */
  envelopeName?: string;
  /** Said « Imprévu » under its name: only the month's list, where a free movement stands among forecasts. */
  isUnplanned?: boolean;
  /** The envelope's own list draws a chevron and the short date (`3 nov.`), as its board does. */
  isInEnvelope?: boolean;
  onToggle: () => void;
  /** Opens the operation for correction; absent where it cannot be edited. */
  onPress?: () => void;
  /**
   * Where the finger was, so the menu opens under it rather than at a corner.
   * Absent alongside `onPress`: a row that cannot be edited has no menu.
   */
  onLongPress?: (anchor: { x: number; y: number }) => void;
}

/**
 * A spend that answers to no envelope: its disc, its name, the day it was
 * noted, and its amount — the same grammar as an envelope's row, so the two
 * kinds of line read as one ledger.
 */
export function TransactionRow({
  transaction,
  currency,
  isSyncing,
  tagSummary,
  envelopeName,
  isUnplanned = false,
  isInEnvelope = false,
  onToggle,
  onPress,
  onLongPress,
}: TransactionRowProps) {
  const theme = useTheme();
  const { locale, t } = useTranslation();
  const ripple = useRipple();
  const financial = useFinancialColors();
  const isChecked = transaction.checkedAt !== null;
  const accent = financial[KIND_ACCENTS[transaction.kind]];
  const muted = theme.colors.onSurfaceVariant;
  const day = formatRelativeDay(
    new Date(transaction.transactionDate),
    new Date(),
    locale,
    isInEnvelope ? "short" : "long",
  );
  // A movement tied to no envelope says so, the way the board names it.
  const when = isUnplanned
    ? `${t("budgets.detail.row.unplanned")} · ${day}`
    : day;

  return (
    <SwipeToPoint
      isChecked={isChecked}
      tint={accent}
      isEnabled
      onPoint={onToggle}
    >
      {(guard) => (
        <Pressable
          style={styles.row}
          onPress={guard(onPress)}
          onLongPress={
            onLongPress === undefined
              ? undefined
              : (event) => {
                  hapticCommit();
                  onLongPress({
                    x: event.nativeEvent.pageX,
                    y: event.nativeEvent.pageY,
                  });
                }
          }
          android_ripple={ripple}
          disabled={onPress === undefined}
          accessibilityRole={onPress === undefined ? undefined : "button"}
          accessibilityHint={
            onLongPress === undefined
              ? undefined
              : t("budgets.detail.activityLongPressHint")
          }
        >
          <PointCircle
            isChecked={isChecked}
            isSyncing={isSyncing}
            label={transaction.name}
            onToggle={guard(onToggle) ?? onToggle}
          />

          <View style={styles.labels}>
            <Text
              variant="titleMedium"
              numberOfLines={1}
              style={{ color: theme.colors.onSurface }}
            >
              {transaction.name}
            </Text>
            <Text
              variant="bodySmall"
              numberOfLines={1}
              style={{ color: muted }}
            >
              {tagSummary === null ? when : `${when} · ${tagSummary}`}
            </Text>
            {envelopeName === undefined ? null : (
              // The envelope it belongs to: what sets it apart from a free
              // operation drawn in the same grammar.
              <View style={styles.envelope}>
                <Icon
                  source="subdirectory-arrow-right"
                  size={ICON_SIZE.sm}
                  color={muted}
                />
                <Text
                  variant="bodySmall"
                  numberOfLines={1}
                  style={[styles.envelopeName, { color: muted }]}
                  // Read as part of the row, with the words the arrow stands for.
                  accessibilityLabel={t("budgets.detail.inEnvelope", {
                    name: envelopeName,
                  })}
                >
                  {envelopeName}
                </Text>
              </View>
            )}
          </View>

          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            // Read with its currency: the printed figure carries none.
            accessibilityLabel={formatCurrency(transaction.amount, currency)}
            style={[
              BRAND_TYPE.rowAmount,
              TABULAR_DIGITS,
              styles.amount,
              { color: theme.colors.onSurface },
            ]}
          >
            {`${transaction.kind === "income" ? "+" : ""}${formatAmount(transaction.amount, currency)}`}
          </Text>
          {isInEnvelope && (
            <MaterialCommunityIcons
              testID="transaction-chevron"
              name="chevron-right"
              size={ICON_SIZE.lg}
              color={theme.colors.onSurfaceVariant}
              importantForAccessibility="no"
            />
          )}
        </Pressable>
      )}
    </SwipeToPoint>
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
    gap: SPACING.sm + SPACING.xs - TARGET_INSET,
    minHeight: ROW.minHeight,
    paddingLeft: SPACING.md - TARGET_INSET,
    paddingRight: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  labels: { flex: 1, gap: SPACING.xxs, paddingVertical: SPACING.sm },
  envelope: { flexDirection: "row", alignItems: "center", gap: SPACING.xxs },
  envelopeName: { flexShrink: 1 },
  // The row's gap is shaved for the disc's touch target; the amount takes the
  // shave back, or a long name ellipsized 6dp from it and the two read as one.
  amount: { maxWidth: "45%", marginLeft: TARGET_INSET },
});

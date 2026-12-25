import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { LedgerRow } from "@/core/ui/ledger";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  BRAND_TYPE,
  DISPLAY_FAMILY,
  ICON_SIZE,
  ROW,
  SPACING,
  TABULAR_DIGITS,
  TOUCH_TARGET,
} from "@/core/ui/theme";

/** The small disc the boards draw their section extras on. */
const DISC = 28;

interface RolloverRowProps {
  title: string;
  subtitle?: string;
  /** Printed amount, signed: « +340 ». */
  amount: string;
  /** Spoken in full, currency included. */
  amountLabel: string;
  /** Absent when there is no earlier budget to open. */
  onPress?: () => void;
}

/**
 * What an earlier month left, as the first line of Revenus: a grey disc with
 * the undo mark, the amount, and a chevron when it opens that month.
 */
export function RolloverRow({
  title,
  subtitle,
  amount,
  amountLabel,
  onPress,
}: RolloverRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <LedgerRow
      testID="budget-rollover-row"
      title={title}
      subtitle={subtitle}
      onPress={onPress}
      accessibilityLabel={[title, subtitle, amountLabel]
        .filter(Boolean)
        .join(", ")}
      leading={
        <View style={[styles.disc, { backgroundColor: v2.sunk }]}>
          <MaterialCommunityIcons
            name="undo-variant"
            size={ICON_SIZE.sm}
            color={v2.ink3}
          />
        </View>
      }
      trailing={
        <View style={styles.amountRow}>
          <Text
            numberOfLines={1}
            style={[
              BRAND_TYPE.rowAmount,
              TABULAR_DIGITS,
              { color: theme.colors.onSurface },
            ]}
          >
            {amount}
          </Text>
          {onPress !== undefined && (
            <MaterialCommunityIcons
              name="chevron-right"
              size={ICON_SIZE.md}
              color={v2.ink3}
            />
          )}
        </View>
      }
    />
  );
}

interface AddForecastRowProps {
  /** « Ajouter une prévision à Dépenses », for TalkBack. */
  accessibilityLabel: string;
  onPress: () => void;
}

/** The last line of a section of the month being lived: a green plus and « Ajouter ». */
export function AddForecastRow({
  accessibilityLabel,
  onPress,
}: AddForecastRowProps) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { t } = useTranslation();

  return (
    <Pressable
      testID="budget-section-add"
      onPress={onPress}
      android_ripple={ripple}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.add}
    >
      <View style={styles.addDisc}>
        <View style={[styles.disc, { backgroundColor: v2.accentWash }]}>
          <MaterialCommunityIcons
            name="plus"
            size={ICON_SIZE.sm}
            color={theme.colors.primary}
          />
        </View>
      </View>
      <Text
        style={[styles.addLabel, { color: theme.colors.primary }]}
        numberOfLines={1}
      >
        {t("budgets.detail.add.label")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  amountRow: { flexDirection: "row", alignItems: "center" },
  add: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: TOUCH_TARGET,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.md,
    gap: SPACING.sm + SPACING.xs,
  },
  addDisc: { width: ROW.disc, alignItems: "center" },
  addLabel: {
    fontFamily: DISPLAY_FAMILY.semiBold,
    fontSize: 15,
    lineHeight: 20,
  },
});

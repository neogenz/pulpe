import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
  CURRENCY_METADATA,
  SUPPORTED_CURRENCIES,
  type SupportedCurrency,
} from "pulpe-shared";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Menu } from "@/core/ui/menu";
import { useRipple } from "@/core/ui/ripple";
import { ICON_SIZE, RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

const CHIP_HEIGHT = 36;

/**
 * Which currency the amounts that follow are in, as the pill at the top right
 * of every step from the income on: its code, a chevron, and Material's menu
 * under it to change it. Every field after the income inherits the answer.
 */
export function CurrencyChip({
  selected,
  onSelect,
}: {
  selected: SupportedCurrency;
  onSelect: (currency: SupportedCurrency) => void;
}) {
  const theme = useTheme();
  const ripple = useRipple();
  const { t } = useTranslation();
  const [isOpen, setOpen] = useState(false);

  return (
    <Menu
      visible={isOpen}
      onDismiss={() => setOpen(false)}
      anchorPosition="bottom"
      anchor={
        <Pressable
          onPress={() => setOpen(true)}
          android_ripple={ripple}
          accessibilityRole="button"
          accessibilityLabel={t("onboarding.currency.change", {
            currency: t(`common.currencyName${selected}`),
          })}
          style={styles.target}
        >
          {/* The menu's anchor clips a slop: the 48 is the pressable's own. */}
          <View
            style={[styles.chip, { backgroundColor: theme.colors.surface }]}
          >
            <Text style={[styles.code, { color: theme.colors.onSurface }]}>
              {selected}
            </Text>
            <MaterialCommunityIcons
              name="chevron-down"
              size={ICON_SIZE.sm}
              color={theme.colors.onSurface}
              importantForAccessibility="no"
            />
          </View>
        </Pressable>
      }
    >
      {SUPPORTED_CURRENCIES.map((currency) => (
        <Menu.Item
          key={currency}
          title={`${CURRENCY_METADATA[currency].flag} ${t(`common.currencyName${currency}`)} (${currency})`}
          trailingIcon={currency === selected ? "check" : undefined}
          onPress={() => {
            setOpen(false);
            onSelect(currency);
          }}
        />
      ))}
    </Menu>
  );
}

const styles = StyleSheet.create({
  target: {
    height: TOUCH_TARGET,
    justifyContent: "center",
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  chip: {
    height: CHIP_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingLeft: SPACING.md - 4,
    paddingRight: SPACING.sm + 2,
    borderRadius: RADIUS.full,
    overflow: "hidden",
  },
  code: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
});

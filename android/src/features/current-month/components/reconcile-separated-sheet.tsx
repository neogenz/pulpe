import type { Asset, SupportedCurrency } from "pulpe-shared";
import { Pressable, StyleSheet } from "react-native";
import { Button, Checkbox, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { formatCurrency } from "@/core/ui/amount-format";
import { useRipple } from "@/core/ui/ripple";
import { FormModal } from "@/core/ui/sheet";
import { SPACING, TOUCH_TARGET } from "@/core/ui/theme";

interface ReconcileSeparatedSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  /** The separated accounts « Choisir » offers, with their current value. */
  accounts: Asset[];
  chosenIds: string[];
  onToggle: (accountId: string) => void;
  currency: SupportedCurrency;
}

/**
 * « Choisir »: which separated accounts hold money that sits on the bank
 * account being compared. Each one's current value comes off « Pour ton budget ».
 */
export function ReconcileSeparatedSheet({
  isVisible,
  onDismiss,
  accounts,
  chosenIds,
  onToggle,
  currency,
}: ReconcileSeparatedSheetProps) {
  const theme = useTheme();
  const ripple = useRipple();
  const { t } = useTranslation();
  const muted = { color: theme.colors.onSurfaceVariant };

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      title={t("home.reconcile.separated.title")}
      footer={
        <Button
          mode="contained"
          onPress={onDismiss}
          testID="reconcile-separated-done"
        >
          {t("home.reconcile.separated.done")}
        </Button>
      }
    >
      <Text variant="bodyMedium" style={muted} textBreakStrategy="balanced">
        {t("home.reconcile.separated.hint")}
      </Text>
      {accounts.map((account) => {
        const isChosen = chosenIds.includes(account.id);
        return (
          <Pressable
            key={account.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChosen }}
            android_ripple={ripple}
            onPress={() => onToggle(account.id)}
            testID={`reconcile-separated-${account.id}`}
            style={styles.row}
          >
            <Checkbox status={isChosen ? "checked" : "unchecked"} />
            <Text variant="bodyLarge" numberOfLines={2} style={styles.grow}>
              {account.name}
            </Text>
            <Text variant="labelLarge" style={muted}>
              {formatCurrency(account.latestValue, currency)}
            </Text>
          </Pressable>
        );
      })}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: TOUCH_TARGET,
  },
  grow: { flex: 1 },
});

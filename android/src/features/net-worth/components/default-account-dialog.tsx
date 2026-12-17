import type { Asset } from "pulpe-shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { Beat, useReached } from "@/core/ui/step-guide";
import { RADIUS, SPACING, TOUCH_TARGET } from "@/core/ui/theme";

/** Whether the dialog makes the account the default, or takes the role off. */
export type DefaultAccountMode = "set" | "unset";

export interface DefaultAccountRequest {
  asset: Asset;
  mode: DefaultAccountMode;
}

/**
 * Shows what the default account does to « Ajouter une dépense » before it is
 * chosen or removed: its « Payé depuis » field fills with the account's name,
 * then is circled. Reduced motion shows the end state at once.
 */
export function DefaultAccountDialog({
  request,
  onConfirm,
  onDismiss,
}: {
  request: DefaultAccountRequest | null;
  onConfirm: (request: DefaultAccountRequest) => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  // Paper fades the dialog out after `request` turns null: the last one keeps its text until it is gone.
  const [shown, setShown] = useState(request);
  if (request !== null && request !== shown) setShown(request);
  return (
    <Portal>
      <Dialog visible={request !== null} onDismiss={onDismiss}>
        <Dialog.Title>{t("netWorth.account.defaultLabel")}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          {shown !== null && <MiniWindow name={shown.asset.name} />}
          <Text variant="bodyMedium">
            {t("netWorth.defaultDialog.explanation")}
          </Text>
        </Dialog.Content>
        <Dialog.Actions style={styles.actions}>
          <Button onPress={onDismiss} contentStyle={styles.target}>
            {t("common.cancel")}
          </Button>
          <Button
            mode="contained"
            contentStyle={styles.target}
            testID="default-account-confirm"
            onPress={() => {
              if (request !== null) onConfirm(request);
              onDismiss();
            }}
          >
            {t(
              shown?.mode === "unset"
                ? "netWorth.account.unsetDefault"
                : "netWorth.defaultDialog.confirm",
            )}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

/** Decorative: the sentence below says the same thing. */
function MiniWindow({ name }: { name: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const isCircled = useReached(2);
  return (
    <View
      style={[
        styles.window,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      testID="default-account-window"
    >
      <Text variant="labelLarge">
        {t("netWorth.defaultDialog.sampleTitle")}
      </Text>
      <Text
        variant="bodySmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("budgets.mutations.description")}
      </Text>
      <View
        style={[styles.field, { borderColor: theme.colors.outlineVariant }]}
      >
        <Text variant="bodyLarge">
          {t("netWorth.defaultDialog.sampleDescription")}
        </Text>
      </View>
      <Text
        variant="bodySmall"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {t("netWorth.account.labelExpense")}
      </Text>
      <View
        style={[
          styles.field,
          {
            borderColor: isCircled
              ? theme.colors.primary
              : theme.colors.outlineVariant,
            borderWidth: isCircled ? 2 : 1,
          },
        ]}
        testID="default-account-field"
      >
        <Beat at={1}>
          <Text variant="bodyLarge">{name}</Text>
        </Beat>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.md },
  window: {
    gap: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  field: {
    minHeight: TOUCH_TARGET,
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
  },
  target: { minHeight: TOUCH_TARGET },
  actions: { flexWrap: "wrap", gap: SPACING.xs },
});

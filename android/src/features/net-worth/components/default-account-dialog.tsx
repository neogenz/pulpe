import type { Asset } from "pulpe-shared";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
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
  return (
    <ConfirmAlert
      isVisible={request !== null}
      onDismiss={onDismiss}
      title={t("netWorth.account.defaultLabel")}
      message={t("netWorth.defaultDialog.explanation")}
      confirmLabel={t(
        request?.mode === "unset"
          ? "netWorth.account.unsetDefault"
          : "netWorth.defaultDialog.confirm",
      )}
      onConfirm={() => {
        if (request !== null) onConfirm(request);
        onDismiss();
      }}
    >
      {request !== null && <MiniWindow name={request.asset.name} />}
    </ConfirmAlert>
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
});

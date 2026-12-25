import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";

import { ActionButton } from "./action-button";
import { SPACING } from "./theme";

export function InlineQueryError({
  onRetry,
  message,
}: {
  onRetry: () => void;
  message?: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const resolvedMessage = message ?? t("system.queryError");

  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.container}
    >
      <Text
        variant="bodyMedium"
        style={{ color: theme.colors.onSurfaceVariant }}
      >
        {resolvedMessage}
      </Text>
      <ActionButton variant="secondary" size="small" onPress={onRetry}>
        {t("common.retry")}
      </ActionButton>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: "flex-start", gap: SPACING.sm },
});

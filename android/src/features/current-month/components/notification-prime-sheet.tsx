import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import { BRAND_TYPE, ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";

/** The bell's disc on `Accueil-rappels`. */
const DISC_SIZE = 56;

interface NotificationPrimeSheetProps {
  isVisible: boolean;
  onDismiss: () => void;
  onEnable: () => void;
}

/**
 * Asks before the system asks. Android remembers a refusal, so the OS prompt is
 * a one-shot in practice — this sheet spends the cheap "no" so the expensive one
 * is never spent cold.
 */
export function NotificationPrimeSheet({
  isVisible,
  onDismiss,
  onEnable,
}: NotificationPrimeSheetProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const v2 = useV2Colors();

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      showsCloseButton={false}
      footer={
        <View style={styles.actions}>
          <ActionButton onPress={onEnable}>
            {t("home.reminderPrime.enable")}
          </ActionButton>
          <ActionButton variant="text" onPress={onDismiss}>
            {t("home.reminderPrime.later")}
          </ActionButton>
        </View>
      }
    >
      <View style={styles.content}>
        <View style={[styles.disc, { backgroundColor: v2.accentWash }]}>
          <MaterialCommunityIcons
            name="bell-outline"
            size={ICON_SIZE.xl}
            color={v2.accentInk}
            accessible={false}
          />
        </View>
        <Text
          accessibilityRole="header"
          style={[
            BRAND_TYPE.sectionTitle,
            styles.centered,
            { color: theme.colors.onSurface },
          ]}
        >
          {t("home.reminderPrime.title")}
        </Text>
        <Text
          variant="bodyLarge"
          style={[styles.centered, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("home.reminderPrime.body")}
        </Text>
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.sm,
    alignItems: "center",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centered: { textAlign: "center" },
  actions: { gap: SPACING.xs },
});

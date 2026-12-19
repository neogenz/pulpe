import { StyleSheet, Text, View } from "react-native";
import { ActivityIndicator, useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { BRAND_TYPE, SPACING } from "@/core/ui/theme";

import {
  dismissSubmissionError,
  submitOnboarding,
  useSubmissionStore,
} from "../onboarding-submission";

/**
 * Covers the flow while the account is being built. It is deliberately not a
 * step: the user has nothing left to answer, and the step underneath is what
 * they return to if the creation fails.
 */
export function SubmissionOverlay() {
  const theme = useTheme();
  const { t } = useTranslation();
  const status = useSubmissionStore((state) => state.status);

  if (status === "idle") return null;

  return (
    <View
      style={[styles.overlay, { backgroundColor: theme.colors.background }]}
      accessibilityViewIsModal
    >
      {status === "submitting" ? (
        <>
          <ActivityIndicator
            accessibilityLabel={t("onboarding.submission.creating")}
          />
          <Text
            style={[
              styles.centered,
              styles.message,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("onboarding.submission.progress")}
          </Text>
        </>
      ) : (
        <>
          <Text
            accessibilityRole="header"
            style={[
              BRAND_TYPE.emptyTitle,
              styles.centered,
              { color: theme.colors.onSurface },
            ]}
          >
            {t("onboarding.submission.failedTitle")}
          </Text>
          <Text
            style={[
              styles.centered,
              styles.message,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("onboarding.submission.failedBody")}
          </Text>
          <View style={styles.actions}>
            <ActionButton onPress={() => void submitOnboarding()}>
              {t("common.retry")}
            </ActionButton>
            {/* Nothing is lost by backing out: the answers are still in the
                draft, and the code chosen a moment ago still opens the vault. */}
            <ActionButton variant="text" onPress={dismissSubmissionError}>
              {t("onboarding.submission.back")}
            </ActionButton>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  centered: { textAlign: "center" },
  message: { fontSize: 16, lineHeight: 22 },
  actions: { alignSelf: "stretch", gap: SPACING.sm },
});

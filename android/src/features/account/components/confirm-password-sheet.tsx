import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { isInvalidCredentials } from "@/core/auth/auth-error";
import { verifyPassword } from "@/core/auth/supabase";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { EntryError } from "@/core/ui/entry-error";
import { FormModal } from "@/core/ui/sheet";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import { SPACING } from "@/core/ui/theme";

/**
 * Stands between an unlocked session and an act only the account holder should
 * be able to perform. Minting a new recovery key invalidates the written-down
 * one, so an unattended phone must not be enough to do it.
 */
export function ConfirmPasswordSheet({
  isVisible,
  onDismiss,
  email,
  title,
  message,
  onConfirmed,
}: {
  isVisible: boolean;
  onDismiss: () => void;
  email: string;
  title: string;
  message: string;
  /** Runs once the password checks out; its failure is shown here. */
  onConfirmed: () => Promise<void>;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCredentialError, setCredentialError] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);

  async function submit() {
    if (password.length === 0 || isSubmitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    setCredentialError(false);
    try {
      await verifyPassword(email, password);
      await onConfirmed();
    } catch (error) {
      setCredentialError(isInvalidCredentials(error));
      setErrorMessage(
        t(
          isInvalidCredentials(error)
            ? "settings.security.confirmPasswordIncorrect"
            : "settings.security.recoveryError",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      isBusy={isSubmitting}
      title={title}
      footer={
        <ActionButton
          onPress={() => void submit()}
          disabled={password.length === 0 || isSubmitting}
          loading={isSubmitting}
        >
          {t("settings.security.confirmPasswordAction")}
        </ActionButton>
      }
    >
      <Text style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {message}
      </Text>

      <View style={styles.field}>
        <SheetLabel>{t("common.password")}</SheetLabel>
        <SheetTextField
          label={t("common.password")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          autoFocus
          isInvalid={isCredentialError}
        />
        {errorMessage !== null && <EntryError>{errorMessage}</EntryError>}
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 23 },
  field: { gap: SPACING.xs + SPACING.xxs },
});

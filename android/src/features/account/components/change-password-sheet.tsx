import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import {
  isAcceptablePassword,
  PASSWORD_CRITERIA,
  PASSWORD_MIN_LENGTH,
} from "@/core/auth/password-rules";
import { isInvalidCredentials } from "@/core/auth/auth-error";
import { useTranslation } from "@/core/i18n/locale-store";
import { hapticSuccess } from "@/core/ui/haptics";
import { updatePassword, verifyPassword } from "@/core/auth/supabase";
import { ActionButton } from "@/core/ui/action-button";
import { EntryError } from "@/core/ui/entry-error";
import { FormModal } from "@/core/ui/sheet";
import { SheetLabel, SheetTextField } from "@/core/ui/sheet-parts";
import { ICON_SIZE, LEGEND_LABEL, SPACING } from "@/core/ui/theme";

/**
 * Changing the password asks for the current one first — Supabase would let an
 * open session change it without proof, and a borrowed unlocked phone is
 * exactly the case that matters. Mirrors `ChangePasswordSheet` on iOS.
 */
export function ChangePasswordSheet({
  isVisible,
  onDismiss,
  email,
  onChanged,
}: {
  isVisible: boolean;
  onDismiss: () => void;
  email: string;
  onChanged: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCredentialError, setCredentialError] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);

  const isConfirmed = newPassword.length > 0 && newPassword === confirmation;
  const isSubmittable =
    currentPassword.length > 0 &&
    isAcceptablePassword(newPassword) &&
    isConfirmed &&
    !isSubmitting;

  async function submit() {
    if (!isSubmittable) return;

    setSubmitting(true);
    setErrorMessage(null);
    setCredentialError(false);
    try {
      await verifyPassword(email, currentPassword);
      await updatePassword(newPassword);
      hapticSuccess();
      onChanged();
    } catch (error) {
      setCredentialError(isInvalidCredentials(error));
      setErrorMessage(
        t(
          isInvalidCredentials(error)
            ? "settings.security.changePasswordCurrentIncorrect"
            : "settings.security.changePasswordError",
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
      title={t("settings.security.changePasswordTitle")}
      footer={
        <ActionButton
          onPress={() => void submit()}
          disabled={!isSubmittable}
          loading={isSubmitting}
        >
          {t("settings.security.changePasswordAction")}
        </ActionButton>
      }
    >
      <Text style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {t("settings.security.changePasswordSubtitle")}
      </Text>

      <View style={styles.field}>
        <SheetLabel>{t("settings.security.changePasswordCurrent")}</SheetLabel>
        <SheetTextField
          label={t("settings.security.changePasswordCurrent")}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          isInvalid={isCredentialError}
        />
        {isCredentialError && errorMessage !== null && (
          <EntryError>{errorMessage}</EntryError>
        )}
      </View>

      <View style={styles.field}>
        <SheetLabel>{t("settings.security.changePasswordNew")}</SheetLabel>
        <SheetTextField
          label={t("settings.security.changePasswordNew")}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />
        <View style={styles.criteria}>
          {PASSWORD_CRITERIA.map((criterion) => {
            const isMet = criterion.isMet(newPassword);
            const color = isMet
              ? theme.colors.primary
              : theme.colors.onSurfaceVariant;

            return (
              <View key={criterion.key} style={styles.criterion}>
                <MaterialCommunityIcons
                  name={isMet ? "check" : "circle-small"}
                  size={ICON_SIZE.sm}
                  color={color}
                  importantForAccessibility="no"
                />
                <Text style={[LEGEND_LABEL, { color }]}>
                  {t(`onboarding.registration.criteria.${criterion.key}`, {
                    count: PASSWORD_MIN_LENGTH,
                  })}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <SheetLabel>{t("settings.security.changePasswordConfirm")}</SheetLabel>
        <SheetTextField
          label={t("settings.security.changePasswordConfirm")}
          value={confirmation}
          onChangeText={setConfirmation}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          isInvalid={confirmation.length > 0 && !isConfirmed}
        />
        {confirmation.length > 0 && !isConfirmed && (
          <EntryError>
            {t("settings.security.changePasswordMismatch")}
          </EntryError>
        )}
        {!isCredentialError && errorMessage !== null && (
          <EntryError>{errorMessage}</EntryError>
        )}
      </View>
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 23 },
  field: { gap: SPACING.xs + SPACING.xxs },
  criteria: { gap: SPACING.xxs, paddingHorizontal: SPACING.xs },
  criterion: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm - 2,
  },
});

import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";
import { API_ERROR_CODES } from "pulpe-shared";

import { isApiError } from "@/core/api/api-error";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { EntryError } from "@/core/ui/entry-error";
import { hapticSuccess } from "@/core/ui/haptics";
import { FieldBlock } from "@/core/ui/keyboard-scroll";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { FormModal } from "@/core/ui/sheet";
import {
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import { ICON_SIZE, RADIUS, SPACING } from "@/core/ui/theme";
import {
  formatRecoveryKey,
  hasInvalidRecoveryKeyCharacters,
  isCompleteRecoveryKey,
  RECOVERY_KEY_LENGTH,
  stripRecoveryKey,
  wrapAtDashes,
} from "@/core/vault/recovery-key";
import { checkRecoveryKey } from "@/core/vault/vault-store";

/**
 * Answers the one question a written-down key raises: is this still the right
 * one? It is checked, never spent — the key keeps working afterwards, which is
 * what makes this safe to run any time.
 */
export function VerifyRecoveryKeySheet({
  isVisible,
  onDismiss,
  onVerified,
}: {
  isVisible: boolean;
  onDismiss: () => void;
  onVerified: () => void;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [hasInvalidCharacters, setHasInvalidCharacters] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setSubmitting] = useState(false);

  function update(input: string) {
    setHasInvalidCharacters(hasInvalidRecoveryKeyCharacters(input));
    setErrorMessage(null);
    setValue(formatRecoveryKey(input));
  }

  async function submit() {
    if (!isCompleteRecoveryKey(value) || isSubmitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await checkRecoveryKey(stripRecoveryKey(value));
      hapticSuccess();
      onVerified();
    } catch (error) {
      const code = isApiError(error) ? error.code : undefined;
      setErrorMessage(
        t(
          code === API_ERROR_CODES.RECOVERY_KEY_INVALID
            ? "vault.recovery.rejected"
            : code === API_ERROR_CODES.RECOVERY_KEY_NOT_CONFIGURED
              ? "vault.recovery.notConfigured"
              : "settings.security.recoveryError",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isComplete = isCompleteRecoveryKey(value);
  const message = hasInvalidCharacters
    ? t("settings.security.recoveryInvalidCharacters")
    : errorMessage;

  return (
    <FormModal
      isVisible={isVisible}
      onDismiss={onDismiss}
      isBusy={isSubmitting}
      title={t("settings.security.verifyRecoveryTitle")}
      footer={
        <ActionButton
          onPress={() => void submit()}
          disabled={!isComplete || isSubmitting}
          loading={isSubmitting}
        >
          {t("settings.security.verifyRecoveryAction")}
        </ActionButton>
      }
    >
      <Text style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {t("settings.security.verifyRecoverySubtitle")}
      </Text>

      <FieldBlock>
        <SheetLabel>{t("vault.recovery.field")}</SheetLabel>
        <SheetTextField
          label={t("vault.recovery.field")}
          value={wrapAtDashes(value)}
          onChangeText={update}
          autoCapitalize="characters"
          autoCorrect={false}
          multiline
          isMonospace
          isInvalid={message !== null}
          autoFocus
        />
        {message !== null ? (
          <EntryError>{message}</EntryError>
        ) : (
          <SheetCaption>
            {t("settings.security.verifyRecoveryHint")}
          </SheetCaption>
        )}
      </FieldBlock>

      {isComplete && message === null && (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.ready, { backgroundColor: v2.accentWash }]}
        >
          <MaterialCommunityIcons
            name="check"
            size={ICON_SIZE.md - 2}
            color={v2.accentInk}
            importantForAccessibility="no"
          />
          <Text style={[styles.readyText, { color: theme.colors.onSurface }]}>
            {t("settings.security.verifyRecoveryReady", {
              count: RECOVERY_KEY_LENGTH,
              total: RECOVERY_KEY_LENGTH,
            })}
          </Text>
        </View>
      )}
    </FormModal>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 16, lineHeight: 23 },
  ready: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    paddingVertical: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: RADIUS.tile,
  },
  readyText: { flex: 1, fontSize: 15, lineHeight: 21 },
});

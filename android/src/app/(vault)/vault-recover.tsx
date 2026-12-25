import { router } from "expo-router";
import { useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_ERROR_CODES } from "pulpe-shared";

import { hapticCommit, hapticSuccess } from "@/core/ui/haptics";
import { normalizeApiError } from "@/core/api/api-error";
import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { APP_URLS } from "@/core/ui/app-urls";
import { DiscControl } from "@/core/ui/disc-control";
import { EntryDisc } from "@/core/ui/entry-disc";
import { EntryError } from "@/core/ui/entry-error";
import { useKeyboardHeight } from "@/core/ui/keyboard-inset";
import { FieldBlock, KeyboardScrollView } from "@/core/ui/keyboard-scroll";
import { useV2Colors } from "@/core/ui/scheme-colors";
import {
  FormCard,
  SheetCaption,
  SheetLabel,
  SheetTextField,
} from "@/core/ui/sheet-parts";
import {
  BRAND_TYPE,
  RADIUS,
  SCREEN_PADDING,
  SHEET,
  SPACING,
} from "@/core/ui/theme";
import {
  formatRecoveryKey,
  hasInvalidRecoveryKeyCharacters,
  isCompleteRecoveryKey,
  RECOVERY_KEY_LENGTH,
  stripRecoveryKey,
  wrapAtDashes,
} from "@/core/vault/recovery-key";
import { recoverVaultWithKey } from "@/core/vault/vault-store";
import { PIN_LENGTH, PinPad } from "@/ui/pin-pad";
import { PinScreen } from "@/ui/pin-screen";
import { usePinEntry } from "@/ui/use-pin-entry";

const HTTP_UNAUTHORIZED = 401;
const STEP_KEYS = ["key", "pin", "newKey"] as const;

/**
 * The way back in when the PIN is gone. The recovery key unwraps the vault so
 * it can be rewrapped under a new PIN — the amounts themselves are never
 * re-encrypted client-side, the server does that under the new key.
 */
export default function VaultRecoverScreen() {
  const [recoveryKey, setRecoveryKey] = useState("");
  const [isEnteringPin, setIsEnteringPin] = useState(false);
  const [rejectionMessage, setRejectionMessage] = useState<string | null>(null);

  function backToKeyStep(message: string | null) {
    setRecoveryKey("");
    setIsEnteringPin(false);
    setRejectionMessage(message);
  }

  return isEnteringPin ? (
    <NewPinStep
      recoveryKey={recoveryKey}
      onBack={() => backToKeyStep(null)}
      onKeyRejected={backToKeyStep}
    />
  ) : (
    <RecoveryKeyStep
      value={recoveryKey}
      rejectionMessage={rejectionMessage}
      onChange={(next) => {
        setRecoveryKey(next);
        setRejectionMessage(null);
      }}
      onSubmit={() => setIsEnteringPin(true)}
    />
  );
}

interface RecoveryKeyStepProps {
  value: string;
  rejectionMessage: string | null;
  onChange: (next: string) => void;
  onSubmit: () => void;
}

function RecoveryKeyStep({
  value,
  rejectionMessage,
  onChange,
  onSubmit,
}: RecoveryKeyStepProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const keyboardHeight = useKeyboardHeight();
  const [hasInvalidCharacters, setHasInvalidCharacters] = useState(false);
  function update(input: string) {
    setHasInvalidCharacters(hasInvalidRecoveryKeyCharacters(input));
    onChange(formatRecoveryKey(input));
  }
  const message = hasInvalidCharacters
    ? t("vault.recovery.invalidCharacters")
    : rejectionMessage;
  const count = stripRecoveryKey(value).length;

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.back}>
        <DiscControl
          icon="arrow-left"
          label={t("common.back")}
          onPress={() => router.back()}
        />
      </View>

      <KeyboardScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <EntryDisc icon="key-outline" />
          <Text
            accessibilityRole="header"
            style={[
              BRAND_TYPE.pinTitle,
              styles.title,
              { color: theme.colors.onSurface },
            ]}
          >
            {t("vault.recovery.title")}
          </Text>
          <Text
            style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}
          >
            {t("vault.recovery.subtitle")}
          </Text>
        </View>

        <FieldBlock>
          <SheetLabel>{t("vault.recovery.field")}</SheetLabel>
          <SheetTextField
            testID="recovery-key"
            label={t("vault.recovery.field")}
            placeholder={t("vault.recovery.placeholder")}
            value={wrapAtDashes(value)}
            onChangeText={update}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect={false}
            multiline
            isMonospace
            isInvalid={message !== null}
          />
          {message !== null ? (
            <EntryError>{message}</EntryError>
          ) : (
            <SheetCaption>
              {t("vault.recovery.count", {
                count,
                total: RECOVERY_KEY_LENGTH,
              })}
            </SheetCaption>
          )}
        </FieldBlock>

        <View style={styles.field}>
          <SheetLabel>{t("vault.recovery.stepsTitle")}</SheetLabel>
          <FormCard>
            {STEP_KEYS.map((step, index) => (
              <StepRow
                key={step}
                number={index + 1}
                label={t(`vault.recovery.steps.${step}`)}
                isCurrent={index === 0}
              />
            ))}
          </FormCard>
        </View>
      </KeyboardScrollView>

      {/* Pinned, and lifted by the keyboard the window does not shrink for:
          "Continuer" stays above the keys while the key is typed. */}
      <View
        style={[styles.actions, { paddingBottom: SPACING.md + keyboardHeight }]}
      >
        <ActionButton
          testID="recovery-continue"
          disabled={!isCompleteRecoveryKey(value)}
          onPress={onSubmit}
        >
          {t("common.continue")}
        </ActionButton>
        <View style={styles.support}>
          <Text
            style={[
              styles.supportText,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("vault.recovery.lostKey")}
          </Text>
          <ActionButton
            variant="text"
            size="small"
            onPress={() => void Linking.openURL(APP_URLS.support)}
          >
            {t("common.contactSupport")}
          </ActionButton>
        </View>
      </View>
    </SafeAreaView>
  );
}

/** A line of « Les étapes »: its number in a small square, the current one in the green wash. */
function StepRow({
  number,
  label,
  isCurrent,
}: {
  number: number;
  label: string;
  isCurrent: boolean;
}) {
  const theme = useTheme();
  const v2 = useV2Colors();
  return (
    <View
      style={styles.step}
      accessible
      accessibilityLabel={`${number}. ${label}`}
    >
      <View
        style={[
          styles.badge,
          { backgroundColor: isCurrent ? v2.accentWash : v2.sunk },
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            { color: isCurrent ? v2.accentInk : theme.colors.onSurfaceVariant },
          ]}
        >
          {number}
        </Text>
      </View>
      <Text
        style={[
          styles.stepText,
          { color: theme.colors.onSurface },
          isCurrent && styles.stepCurrent,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

interface NewPinStepProps {
  recoveryKey: string;
  onBack: () => void;
  onKeyRejected: (message: string) => void;
}

function NewPinStep({ recoveryKey, onBack, onKeyRejected }: NewPinStepProps) {
  const { t } = useTranslation();
  const [isConfirming, setIsConfirming] = useState(false);
  const firstPin = useRef<string | null>(null);
  const signOut = useSessionStore((state) => state.signOut);

  const { pin, setPin, errorMessage, isBusy } = usePinEntry(
    async (candidate) => {
      if (firstPin.current === null) {
        firstPin.current = candidate;
        setIsConfirming(true);
        hapticCommit();
        return null;
      }

      if (candidate !== firstPin.current) {
        firstPin.current = null;
        setIsConfirming(false);
        return t("vault.pinMismatch");
      }

      try {
        await recoverVaultWithKey(stripRecoveryKey(recoveryKey), candidate);
        hapticSuccess();
        return null;
      } catch (error) {
        const apiError = normalizeApiError(error);
        if (apiError.status === HTTP_UNAUTHORIZED) {
          void signOut().catch(() => undefined);
          return null;
        }
        const message =
          apiError.code === API_ERROR_CODES.RECOVERY_KEY_INVALID
            ? t("vault.recovery.rejected")
            : apiError.code === API_ERROR_CODES.RECOVERY_KEY_NOT_CONFIGURED
              ? t("vault.recovery.notConfigured")
              : t("vault.error");
        onKeyRejected(message);
        return null;
      }
    },
  );

  return (
    <PinScreen
      title={t(isConfirming ? "vault.confirmPin" : "vault.setup.title")}
      subtitle={
        isConfirming
          ? t("vault.repeatPin")
          : t("vault.setup.subtitle", { count: PIN_LENGTH })
      }
      footer={
        <ActionButton variant="text" size="small" onPress={onBack}>
          {t("common.back")}
        </ActionButton>
      }
    >
      <PinPad
        value={pin}
        onChange={setPin}
        errorMessage={errorMessage}
        isDisabled={isBusy}
      />
    </PinScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  back: { paddingHorizontal: SCREEN_PADDING - SPACING.xs },
  content: {
    flexGrow: 1,
    paddingHorizontal: SHEET.gutter,
    paddingBottom: SPACING.md,
    gap: SHEET.gap,
  },
  intro: {
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  title: { textAlign: "center" },
  subtitle: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  field: { gap: SPACING.xs + SPACING.xxs },
  actions: {
    gap: SPACING.xs,
    paddingTop: SPACING.sm,
    paddingHorizontal: SHEET.gutter,
  },
  support: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  supportText: { fontSize: 15, lineHeight: 20 },
  step: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm + SPACING.xs,
    minHeight: SHEET.rowHeight,
    paddingVertical: SPACING.sm,
  },
  badge: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 14, lineHeight: 19, fontWeight: "700" },
  stepText: { flex: 1, fontSize: 16, lineHeight: 22 },
  stepCurrent: { fontWeight: "600" },
});

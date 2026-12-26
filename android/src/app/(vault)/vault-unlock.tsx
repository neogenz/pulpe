import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Link } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "react-native-paper";

import { sessionFirstName } from "@/core/auth/session-first-name";
import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { useRipple } from "@/core/ui/ripple";
import { useV2Colors } from "@/core/ui/scheme-colors";
import { RADIUS, SPACING } from "@/core/ui/theme";
import {
  unlockVaultWithBiometrics,
  unlockVaultWithPin,
  useVaultStore,
} from "@/core/vault/vault-store";
import { PinPad } from "@/ui/pin-pad";
import { PinScreen } from "@/ui/pin-screen";
import { usePinEntry } from "@/ui/use-pin-entry";

export default function VaultUnlockScreen() {
  const theme = useTheme();
  const v2 = useV2Colors();
  const ripple = useRipple();
  const { t } = useTranslation();
  const isBiometricAvailable = useVaultStore(
    (state) => state.isBiometricAvailable,
  );
  const isLegacyBiometricAvailable = useVaultStore(
    (state) => state.isLegacyBiometricAvailable,
  );
  const signOut = useSessionStore((state) => state.signOut);
  const firstName = useSessionStore((state) => sessionFirstName(state.user));
  const [biometricError, setBiometricError] = useState<string | null>(null);

  const { pin, setPin, errorMessage, isBusy } = usePinEntry(
    async (candidate) => {
      await unlockVaultWithPin(candidate);
      return null;
    },
  );

  const hasPrompted = useRef(false);
  const promptBiometric = useCallback(async () => {
    hasPrompted.current = true;
    setBiometricError(null);
    try {
      await unlockVaultWithBiometrics();
    } catch {
      setBiometricError(t("vault.error"));
    }
  }, [t]);

  // Once per mount: a returning user should meet the sensor, not the keypad.
  // Dismissing it falls through to the PIN, which is always available.
  useEffect(() => {
    if (!isBiometricAvailable || hasPrompted.current) return;
    void promptBiometric();
  }, [isBiometricAvailable, promptBiometric]);

  return (
    <PinScreen
      testID="vault-unlock"
      title={
        firstName === null
          ? t("vault.unlock.greetingAnonymous")
          : t("vault.unlock.greeting", { name: firstName })
      }
      subtitle={t("vault.unlock.subtitle")}
      mark={
        firstName === null ? undefined : (
          <View
            importantForAccessibility="no-hide-descendants"
            style={[styles.avatar, { backgroundColor: v2.accentWash }]}
          >
            <Text style={[styles.initial, { color: v2.accentInk }]}>
              {firstName.charAt(0).toLocaleUpperCase()}
            </Text>
          </View>
        )
      }
      topAction={{
        label: t("common.signOut"),
        onPress: () => void signOut().catch(() => undefined),
      }}
      footer={
        <Link href="/vault-recover" asChild>
          <ActionButton variant="text" size="small">
            {t("vault.unlock.forgot")}
          </ActionButton>
        </Link>
      }
    >
      <PinPad
        value={pin}
        onChange={setPin}
        errorMessage={errorMessage ?? biometricError}
        isDisabled={isBusy}
        accessory={
          isBiometricAvailable || isLegacyBiometricAvailable ? (
            <Pressable
              onPress={() => void promptBiometric()}
              android_ripple={ripple}
              accessibilityRole="button"
              accessibilityLabel={t("vault.unlock.biometric")}
              style={styles.biometric}
            >
              <MaterialCommunityIcons
                // The sensor Android reaches for first, drawn as a fingerprint
                // where the boards draw Face ID.
                name="fingerprint"
                size={BIOMETRIC_GLYPH}
                color={theme.colors.primary}
              />
            </Pressable>
          ) : null
        }
      />
    </PinScreen>
  );
}

const BIOMETRIC_GLYPH = 30;
const AVATAR = 64;

const styles = StyleSheet.create({
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.sm,
  },
  initial: { fontSize: 24, lineHeight: 32, fontWeight: "700" },
  biometric: {
    flex: 1,
    width: "100%",
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xs,
  },
});

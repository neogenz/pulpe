import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Appbar, useTheme } from "react-native-paper";

import { ScreenAppBar } from "@/core/ui/screen-app-bar";

import { useSessionStore } from "@/core/auth/session-store";
import { canUseBiometricUnlock } from "@/core/crypto/biometrics";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { Card } from "@/core/ui/card";
import { ConfirmAlert } from "@/core/ui/confirm-alert";
import { InfoBanner } from "@/core/ui/info-banner";
import {
  LEGEND_LABEL,
  SCREEN_PADDING,
  SPACING,
  TOUCH_SLOP,
} from "@/core/ui/theme";
import { Notice } from "@/core/ui/notice";
import { AUTO_LOCK_DELAY_MINUTES } from "@/core/vault/auto-lock";
import {
  disableVaultBiometrics,
  enableVaultBiometrics,
  lockVault,
  renewRecoveryKey,
  useVaultStore,
} from "@/core/vault/vault-store";
import {
  useDeleteAccount,
  useUserProfile,
} from "@/features/account/account-queries";
import { ChangePasswordSheet } from "@/features/account/components/change-password-sheet";
import { ConfirmPasswordSheet } from "@/features/account/components/confirm-password-sheet";
import {
  SettingsRow,
  SettingsSection,
  SettingsSectionTitle,
  SettingsSwitchRow,
} from "@/features/account/components/settings-section";
import { VerifyRecoveryKeySheet } from "@/features/account/components/verify-recovery-key-sheet";

type OpenSheet = "password" | "regenerate" | "verify" | null;

/**
 * Everything that decides who gets in and what happens when they cannot.
 * Mirrors `SecuritySettingsView` on iOS, danger zone included.
 */
export default function SecuritySettingsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const profile = useUserProfile();
  const sessionEmail = useSessionStore((state) => state.user?.email);
  const signOut = useSessionStore((state) => state.signOut);
  const isBiometricEnabled = useVaultStore(
    (state) => state.isBiometricAvailable,
  );
  const removeAccount = useDeleteAccount();
  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [isDisablingBiometrics, setDisablingBiometrics] = useState(false);
  const [isDeletingAccount, setDeletingAccount] = useState(false);
  const [isBiometricBusy, setBiometricBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // shortcut: read once per visit, so a finger enrolled while this screen
  // stays open shows up only on the next visit; re-check on AppState if needed.
  const [canUseBiometrics] = useState(canUseBiometricUnlock);
  const biometricLabel = t("settings.security.biometric");
  const email = profile.data?.email ?? sessionEmail ?? "";

  async function enableBiometrics() {
    setBiometricBusy(true);
    try {
      const isEnabled = await enableVaultBiometrics();
      setNotice(
        isEnabled
          ? t("settings.security.biometricEnabled")
          : t("settings.security.biometricEnableError"),
      );
    } catch {
      setNotice(t("settings.security.biometricEnableError"));
    } finally {
      setBiometricBusy(false);
    }
  }

  async function disableBiometrics() {
    setBiometricBusy(true);
    try {
      await disableVaultBiometrics();
      setNotice(t("settings.security.biometricDisabled"));
    } catch {
      setNotice(t("settings.security.biometricDisableError"));
    } finally {
      setBiometricBusy(false);
      setDisablingBiometrics(false);
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.background }]}>
      <ScreenAppBar largeTitle={t("settings.security.title")}>
        <Appbar.BackAction
          hitSlop={TOUCH_SLOP}
          onPress={() => router.back()}
          accessibilityLabel={t("common.back")}
        />
      </ScreenAppBar>

      <ScrollView contentContainerStyle={styles.content}>
        <InfoBanner icon="lock-outline">
          {t("settings.security.intro")}
        </InfoBanner>

        <SettingsSection title={t("settings.security.accessSection")}>
          <SettingsRow
            isFirst
            title={t("settings.security.pinTitle")}
            description={t("settings.security.pinDescription")}
            onPress={() => router.push("/settings/change-pin")}
          />
          {/* Kept while enabled so it can still be turned off. */}
          {(canUseBiometrics || isBiometricEnabled) && (
            <SettingsSwitchRow
              title={biometricLabel}
              description={t("settings.security.biometricDescription")}
              value={isBiometricEnabled}
              isDisabled={isBiometricBusy}
              onValueChange={(next) =>
                next ? void enableBiometrics() : setDisablingBiometrics(true)
              }
            />
          )}
          {/* The vault closes on its own after a spell in the background; this
              is for the moment the user knows they are handing the phone over
              and does not want to wait it out. */}
          <SettingsRow
            title={t("settings.security.lockTitle")}
            description={t("settings.security.lockDescription", {
              count: AUTO_LOCK_DELAY_MINUTES,
            })}
            hasChevron={false}
            onPress={() => void lockVault()}
          />
        </SettingsSection>

        <SettingsSection title={t("settings.security.signInSection")}>
          <SettingsRow
            isFirst
            title={t("common.password")}
            description={t("settings.security.passwordDescription", { email })}
            isDisabled={email.length === 0}
            onPress={() => setSheet("password")}
          />
        </SettingsSection>

        <SettingsSection
          title={t("settings.security.recoverySection")}
          footnote={t("settings.security.recoveryFootnote")}
        >
          <SettingsRow
            isFirst
            title={t("settings.security.verifyRecoveryRow")}
            description={t("settings.security.verifyRecoveryDescription")}
            onPress={() => setSheet("verify")}
          />
          <SettingsRow
            title={t("settings.security.regenerateRecoveryRow")}
            description={t("settings.security.regenerateRecoveryDescription")}
            isDisabled={email.length === 0}
            onPress={() => setSheet("regenerate")}
          />
        </SettingsSection>

        <View style={styles.danger}>
          <SettingsSectionTitle>
            {t("settings.security.dangerSection")}
          </SettingsSectionTitle>
          <Card mode="contained">
            <View style={styles.dangerRow}>
              <View style={styles.dangerText}>
                <Text
                  style={[
                    styles.dangerTitle,
                    { color: theme.colors.onSurface },
                  ]}
                >
                  {t("settings.security.deleteAccountTitle")}
                </Text>
                <Text
                  style={[
                    styles.dangerCaption,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {t("settings.security.deleteAccountDescription")}
                </Text>
              </View>
              <ActionButton
                variant="destructive"
                size="small"
                onPress={() => setDeletingAccount(true)}
              >
                {t("common.delete")}
              </ActionButton>
            </View>
          </Card>
        </View>
      </ScrollView>

      {/* Mounted only while open: each sheet seeds its fields once. */}
      {sheet === "password" && (
        <ChangePasswordSheet
          isVisible
          onDismiss={() => setSheet(null)}
          email={email}
          onChanged={() => {
            setSheet(null);
            setNotice(t("settings.security.passwordChanged"));
          }}
        />
      )}

      {sheet === "regenerate" && (
        <ConfirmPasswordSheet
          isVisible
          onDismiss={() => setSheet(null)}
          email={email}
          title={t("settings.security.regenerateRecoveryTitle")}
          message={t("settings.security.regenerateRecoveryMessage")}
          onConfirmed={async () => {
            // The key itself is shown by the app-level notice the vault store
            // raises, which outlives this sheet.
            await renewRecoveryKey();
            setSheet(null);
          }}
        />
      )}

      {sheet === "verify" && (
        <VerifyRecoveryKeySheet
          isVisible
          onDismiss={() => setSheet(null)}
          onVerified={() => {
            setSheet(null);
            setNotice(t("settings.security.verifyRecoveryValid"));
          }}
        />
      )}

      <ConfirmAlert
        isVisible={isDisablingBiometrics}
        onDismiss={() => setDisablingBiometrics(false)}
        title={t("settings.security.biometricDisableTitle")}
        message={t("settings.security.biometricDisableDescription")}
        confirmLabel={t("settings.security.biometricDisableAction")}
        isBusy={isBiometricBusy}
        onConfirm={() => void disableBiometrics()}
      />

      <ConfirmAlert
        isVisible={isDeletingAccount}
        onDismiss={() => setDeletingAccount(false)}
        title={t("settings.security.deleteAccountDialogTitle")}
        message={t("settings.security.deleteAccountDialogDescription")}
        confirmLabel={t("settings.security.deleteAccountTitle")}
        isDestructive
        isBusy={removeAccount.isPending}
        onConfirm={() =>
          removeAccount.mutate(undefined, {
            // Signing out is the confirmation: the account is gone, so
            // staying on a screen that reads from it would only fail.
            onSuccess: () => void signOut().catch(() => undefined),
            onError: () => {
              setDeletingAccount(false);
              setNotice(t("settings.security.deleteAccountError"));
            },
          })
        }
      />

      <Notice visible={notice !== null} onDismiss={() => setNotice(null)}>
        {notice ?? ""}
      </Notice>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: SPACING.sm,
    gap: SPACING.lg - 2,
    paddingBottom: SPACING.xxl,
  },
  danger: { gap: SPACING.sm - 2 },
  dangerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    padding: SPACING.md,
  },
  dangerText: { flex: 1, gap: 3 },
  dangerTitle: { fontSize: 16, lineHeight: 21, fontWeight: "600" },
  dangerCaption: LEGEND_LABEL,
});

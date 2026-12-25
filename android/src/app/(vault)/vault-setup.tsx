import { Text } from "react-native";
import { useTheme } from "react-native-paper";

import { useSessionStore } from "@/core/auth/session-store";
import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { PIN_LENGTH, PinPad } from "@/ui/pin-pad";
import { PinScreen } from "@/ui/pin-screen";
import { usePinCeremony } from "@/ui/use-pin-ceremony";

/**
 * First run of the vault: the PIN chosen here is what every amount in the
 * account gets encrypted under, so it is typed twice before it counts.
 */
export default function VaultSetupScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const signOut = useSessionStore((state) => state.signOut);
  // Nothing to do on success: the store flips to `unlocked` and the router
  // leaves this screen on its own.
  const { pin, setPin, errorMessage, isBusy, isConfirming, restart } =
    usePinCeremony(() => {});

  return (
    <PinScreen
      eyebrow={t("vault.setup.step", {
        current: isConfirming ? 2 : 1,
        total: 2,
      })}
      testID="vault-setup"
      title={t(isConfirming ? "vault.confirmPin" : "vault.setup.title")}
      subtitle={
        isConfirming
          ? t("vault.repeatPin")
          : t("vault.setup.subtitle", { count: PIN_LENGTH })
      }
      topAction={{
        label: t("common.signOut"),
        isDisabled: isBusy,
        onPress: () => void signOut().catch(() => undefined),
      }}
      footer={
        isConfirming ? (
          <ActionButton variant="text" disabled={isBusy} onPress={restart}>
            {t("vault.setup.changeCode")}
          </ActionButton>
        ) : (
          <Text
            style={{
              color: theme.colors.onSurfaceVariant,
              fontSize: 13,
              lineHeight: 18,
            }}
          >
            {t("vault.setup.next")}
          </Text>
        )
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

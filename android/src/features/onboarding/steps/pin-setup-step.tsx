import { Text } from "react-native";
import { useTheme } from "react-native-paper";

import { useTranslation } from "@/core/i18n/locale-store";
import { ActionButton } from "@/core/ui/action-button";
import { PIN_LENGTH, PinPad } from "@/ui/pin-pad";
import { PinScreen } from "@/ui/pin-screen";
import { usePinCeremony } from "@/ui/use-pin-ceremony";

import { goToPreviousStep, markPinSetupCompleted } from "../onboarding-store";
import { submitOnboarding } from "../onboarding-submission";

/**
 * The last step, and the only one that changes something outside the device:
 * the code chosen here derives the key every amount is encrypted under, so the
 * budget can only be created once it exists. Same ceremony as
 * `(vault)/vault-setup`, run inside the flow — routing out to the vault group
 * would drop the user into a screen with no way back to the preview.
 */
export function PinSetupStep() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { pin, setPin, errorMessage, isBusy, isConfirming, restart } =
    usePinCeremony(() => {
      markPinSetupCompleted();
      // Not awaited: its own overlay reports how it goes, and holding the pad
      // busy would leave the user staring at a locked keypad meanwhile.
      void submitOnboarding();
    });

  return (
    <PinScreen
      eyebrow={t("vault.setup.step", {
        current: isConfirming ? 2 : 1,
        total: 2,
      })}
      title={t(isConfirming ? "vault.confirmPin" : "vault.setup.title")}
      subtitle={
        isConfirming
          ? t("vault.repeatPin")
          : t("vault.setup.subtitle", { count: PIN_LENGTH })
      }
      topAction={{
        label: t("onboarding.pin.back"),
        isDisabled: isBusy,
        onPress: () => goToPreviousStep(),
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
              textAlign: "center",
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

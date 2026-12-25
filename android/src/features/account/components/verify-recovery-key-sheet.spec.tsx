import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { RECOVERY_KEY_LENGTH } from "@/core/vault/recovery-key";
import { checkRecoveryKey } from "@/core/vault/vault-store";

import { VerifyRecoveryKeySheet } from "./verify-recovery-key-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/vault/vault-store", () => ({ checkRecoveryKey: jest.fn() }));

const READY = "settings.security.verifyRecoveryReady";

it("stops saying a key is ready once it was refused", async () => {
  jest.mocked(checkRecoveryKey).mockRejectedValue(new Error("refused"));
  const view = await render(
    <PaperProvider>
      <VerifyRecoveryKeySheet
        isVisible
        onDismiss={jest.fn()}
        onVerified={jest.fn()}
      />
    </PaperProvider>,
  );

  await fireEvent.changeText(
    view.getByLabelText("vault.recovery.field"),
    "A".repeat(RECOVERY_KEY_LENGTH),
  );
  expect(view.getByText(READY)).toBeTruthy();

  await fireEvent.press(
    view.getByText("settings.security.verifyRecoveryAction"),
  );
  await waitFor(() =>
    expect(view.getByText("settings.security.recoveryError")).toBeTruthy(),
  );
  expect(view.queryByText(READY)).toBeNull();
});

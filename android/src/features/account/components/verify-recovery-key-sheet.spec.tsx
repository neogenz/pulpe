import { fireEvent, render } from "@testing-library/react-native";
import { API_ERROR_CODES } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { ApiError } from "@/core/api/api-error";
import { RECOVERY_KEY_LENGTH } from "@/core/vault/recovery-key";
import { verifyRecoveryKey } from "@/core/vault/vault-api";

import { VerifyRecoveryKeySheet } from "./verify-recovery-key-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/vault/vault-api", () => ({ verifyRecoveryKey: jest.fn() }));

const READY = "settings.security.verifyRecoveryReady";

const refusedAs = (code: string) => new ApiError("refused", code, 400, null);

it.each([
  [
    "wrong",
    refusedAs(API_ERROR_CODES.RECOVERY_KEY_INVALID),
    "vault.recovery.rejected",
  ],
  [
    "missing on the server",
    refusedAs(API_ERROR_CODES.RECOVERY_KEY_NOT_CONFIGURED),
    "vault.recovery.notConfigured",
  ],
  ["unreadable", new Error("refused"), "settings.security.recoveryError"],
])("stops saying a key is ready once it was %s", async (_why, error, text) => {
  jest.mocked(verifyRecoveryKey).mockRejectedValue(error);
  const view = await render(
    <PaperProvider>
      <VerifyRecoveryKeySheet onDismiss={jest.fn()} onVerified={jest.fn()} />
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
  expect(await view.findByText(text)).toBeTruthy();
  expect(view.queryByText(READY)).toBeNull();
});

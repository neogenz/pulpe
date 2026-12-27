import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { PaperProvider } from "react-native-paper";

import SecuritySettingsScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/security";

const mockInvalidCredentials = new Error("invalid credentials");
const mockBiometrics = { canUse: true };
const mockProfile = { data: { email: "max@example.com" } };
const mockSignOut = jest.fn(async () => undefined);
const mockSession = {
  user: { email: "session@example.com" },
  signOut: mockSignOut,
};
const mockVault = { isBiometricAvailable: false };
const mockDelete = { mutate: jest.fn(), isPending: false };
const mockEnableBiometrics = jest.fn(async () => true);
const mockDisableBiometrics = jest.fn(async () => undefined);
const mockLockVault = jest.fn(async () => undefined);
const mockRenewRecoveryKey = jest.fn(async () => undefined);
const mockVerifyPassword = jest.fn(
  async (_email: string, _password: string) => undefined,
);
const mockUpdatePassword = jest.fn(async (_password: string) => undefined);

// Mocks the native check, not our helper, so a helper that ignores it fails here.
jest.mock("expo-secure-store", () => ({
  canUseBiometricAuthentication: () => mockBiometrics.canUse,
}));
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/auth/auth-error", () => ({
  isInvalidCredentials: (error: unknown) => error === mockInvalidCredentials,
}));
jest.mock("@/core/auth/supabase", () => ({
  updatePassword: (password: string) => mockUpdatePassword(password),
  verifyPassword: (email: string, password: string) =>
    mockVerifyPassword(email, password),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (selector: (state: typeof mockSession) => unknown) =>
    selector(mockSession),
}));
jest.mock("@/core/vault/vault-store", () => ({
  disableVaultBiometrics: () => mockDisableBiometrics(),
  enableVaultBiometrics: () => mockEnableBiometrics(),
  lockVault: () => mockLockVault(),
  renewRecoveryKey: () => mockRenewRecoveryKey(),
  useVaultStore: (selector: (state: typeof mockVault) => unknown) =>
    selector(mockVault),
}));
jest.mock("@/features/account/account-queries", () => ({
  useDeleteAccount: () => mockDelete,
  useUserProfile: () => mockProfile,
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
// The real module reads `ENV`, which has no variables under Jest.
jest.mock("@/core/vault/auto-lock", () => ({ AUTO_LOCK_DELAY_MINUTES: 5 }));
jest.mock("@/core/ui/screen-app-bar", () => ({
  ScreenAppBar: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/core/ui/field-error", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    FieldError: ({ children }: { children: React.ReactNode }) => (
      <Text>{children}</Text>
    ),
  };
});
jest.mock("@/core/ui/notice", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    Notice: ({
      visible,
      children,
    }: {
      visible: boolean;
      children: React.ReactNode;
    }) => (visible ? <Text>{children}</Text> : null),
  };
});
jest.mock("@/core/ui/sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      isVisible,
      title,
      children,
      footer,
      onDismiss,
      isBusy,
    }: {
      isVisible: boolean;
      title: string;
      children: React.ReactNode;
      footer: React.ReactNode;
      onDismiss: () => void;
      isBusy: boolean;
    }) =>
      isVisible ? (
        <View>
          <Text>{title}</Text>
          {children}
          {footer}
          <Pressable
            accessibilityLabel="dismiss-form"
            disabled={isBusy}
            onPress={onDismiss}
          />
        </View>
      ) : null,
  };
});
jest.mock("@/features/account/components/verify-recovery-key-sheet", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    VerifyRecoveryKeySheet: ({ onVerified }: { onVerified: () => void }) => (
      <Pressable onPress={onVerified}>
        <Text>verify-recovery</Text>
      </Pressable>
    ),
  };
});
/** The switch reports a change, it is not pressed: RN's `Switch` ignores a tap in tests. */
function toggle(element: Parameters<typeof fireEvent>[0], next: boolean) {
  return fireEvent(element, "valueChange", next);
}

/** The alert's action shares its words with the row that opens it: the alert comes last. */
function confirmDeletion(view: Awaited<ReturnType<typeof render>>) {
  return view.getAllByText("settings.security.deleteAccountTitle").at(-1)!;
}

function Screen() {
  return (
    <PaperProvider>
      <SecuritySettingsScreen />
    </PaperProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockBiometrics.canUse = true;
  mockProfile.data = { email: "max@example.com" };
  mockVault.isBiometricAvailable = false;
  mockDelete.isPending = false;
  mockEnableBiometrics.mockResolvedValue(true);
  mockDisableBiometrics.mockResolvedValue(undefined);
  mockVerifyPassword.mockResolvedValue(undefined);
  mockUpdatePassword.mockResolvedValue(undefined);
});

it("opens PIN, locks immediately and changes a verified password", async () => {
  const view = await render(<Screen />);
  await fireEvent.press(view.getByText("settings.security.pinTitle"));
  expect(router.push).toHaveBeenCalledWith("/settings/change-pin");
  await fireEvent.press(view.getByText("settings.security.lockTitle"));
  expect(mockLockVault).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByText("common.password"));
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordCurrent"),
    "old-password",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordNew"),
    "StrongPassword42!",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordConfirm"),
    "StrongPassword42!",
  );
  await fireEvent.press(
    view.getByText("settings.security.changePasswordAction"),
  );
  await waitFor(() =>
    expect(mockVerifyPassword).toHaveBeenCalledWith(
      "max@example.com",
      "old-password",
    ),
  );
  expect(mockUpdatePassword).toHaveBeenCalledWith("StrongPassword42!");
  expect(view.getByText("settings.security.passwordChanged")).toBeTruthy();
});

it("keeps password changes safe when current credentials are rejected", async () => {
  mockVerifyPassword.mockRejectedValueOnce(mockInvalidCredentials);
  const view = await render(<Screen />);
  await fireEvent.press(view.getByText("common.password"));
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordCurrent"),
    "wrong",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordNew"),
    "StrongPassword42!",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordConfirm"),
    "StrongPassword42!",
  );
  await fireEvent.press(
    view.getByText("settings.security.changePasswordAction"),
  );

  expect(
    await view.findByText("settings.security.changePasswordCurrentIncorrect"),
  ).toBeTruthy();
  expect(mockUpdatePassword).not.toHaveBeenCalled();
  expect(mockSignOut).not.toHaveBeenCalled();
});

it("enables biometrics and reports a recoverable authentication failure", async () => {
  const view = await render(<Screen />);
  await toggle(
    view.getByLabelText("settings.security.biometric"),
    !mockVault.isBiometricAvailable,
  );
  expect(
    await view.findByText("settings.security.biometricEnabled"),
  ).toBeTruthy();

  mockEnableBiometrics.mockRejectedValueOnce(new Error("cancelled"));
  await toggle(
    view.getByLabelText("settings.security.biometric"),
    !mockVault.isBiometricAvailable,
  );
  expect(
    await view.findByText("settings.security.biometricEnableError"),
  ).toBeTruthy();
  expect(view.getByLabelText("settings.security.biometric")).toBeEnabled();
});

it("disables biometrics only after an explicit confirmation", async () => {
  mockVault.isBiometricAvailable = true;
  const view = await render(<Screen />);
  await toggle(
    view.getByLabelText("settings.security.biometric"),
    !mockVault.isBiometricAvailable,
  );
  expect(mockDisableBiometrics).not.toHaveBeenCalled();
  await fireEvent.press(
    view.getByText("settings.security.biometricDisableAction"),
  );
  await waitFor(() => expect(mockDisableBiometrics).toHaveBeenCalledTimes(1));
  expect(view.getByText("settings.security.biometricDisabled")).toBeTruthy();
});

it("hides biometrics when Class 3 is not usable", async () => {
  mockBiometrics.canUse = false;
  const view = await render(<Screen />);
  expect(view.queryByLabelText("settings.security.biometric")).toBeNull();
});

it("keeps an enabled biometric switch so it can be turned off", async () => {
  mockBiometrics.canUse = false;
  mockVault.isBiometricAvailable = true;
  const view = await render(<Screen />);
  await toggle(
    view.getByLabelText("settings.security.biometric"),
    !mockVault.isBiometricAvailable,
  );
  await fireEvent.press(
    view.getByText("settings.security.biometricDisableAction"),
  );
  await waitFor(() => expect(mockDisableBiometrics).toHaveBeenCalledTimes(1));
});

it("signs out exactly once after confirmed account deletion", async () => {
  const view = await render(<Screen />);
  await fireEvent.press(view.getByText("common.delete"));
  await fireEvent.press(confirmDeletion(view));
  expect(mockDelete.mutate).toHaveBeenCalledTimes(1);
  const callbacks = mockDelete.mutate.mock.calls[0][1] as {
    onSuccess: () => void;
  };
  callbacks.onSuccess();
  expect(mockSignOut).toHaveBeenCalledTimes(1);

  mockDelete.isPending = true;
  await view.rerender(<Screen />);
  await fireEvent.press(confirmDeletion(view));
  expect(mockDelete.mutate).toHaveBeenCalledTimes(1);
});

it("closes a rejected deletion with an error and allows a retry", async () => {
  const view = await render(<Screen />);
  await fireEvent.press(view.getByText("common.delete"));
  await fireEvent.press(confirmDeletion(view));
  const callbacks = mockDelete.mutate.mock.calls[0][1] as {
    onError: () => void;
  };
  await act(() => callbacks.onError());
  expect(view.getByText("settings.security.deleteAccountError")).toBeTruthy();
  expect(mockSignOut).not.toHaveBeenCalled();

  await fireEvent.press(view.getByText("common.delete"));
  await fireEvent.press(confirmDeletion(view));
  expect(mockDelete.mutate).toHaveBeenCalledTimes(2);
});

it("says when the two new passwords differ and keeps the old one", async () => {
  const view = await render(<Screen />);
  await fireEvent.press(view.getByText("common.password"));
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordCurrent"),
    "CurrentPassword42!",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordNew"),
    "StrongPassword42!",
  );
  await fireEvent.changeText(
    view.getByLabelText("settings.security.changePasswordConfirm"),
    "StrongPassword42",
  );

  expect(
    view.getByText("settings.security.changePasswordMismatch"),
  ).toBeTruthy();
  await fireEvent.press(
    view.getByText("settings.security.changePasswordAction"),
  );
  expect(mockVerifyPassword).not.toHaveBeenCalled();
  expect(mockUpdatePassword).not.toHaveBeenCalled();
});

it("says biometrics stayed off when the enrolment is declined", async () => {
  mockEnableBiometrics.mockResolvedValueOnce(false);
  const view = await render(<Screen />);

  await toggle(view.getByLabelText("settings.security.biometric"), true);

  expect(
    await view.findByText("settings.security.biometricEnableError"),
  ).toBeTruthy();
});

it("holds the biometric question until the keystore has answered", async () => {
  mockVault.isBiometricAvailable = true;
  let answer = (_value: undefined) => {};
  mockDisableBiometrics.mockReturnValueOnce(
    new Promise<undefined>((resolve) => {
      answer = resolve;
    }),
  );
  const view = await render(<Screen />);
  await toggle(view.getByLabelText("settings.security.biometric"), false);
  await fireEvent.press(
    view.getByText("settings.security.biometricDisableAction"),
  );

  expect(view.getByRole("button", { name: "common.cancel" })).toBeDisabled();
  await act(() => answer(undefined));
  expect(view.queryByRole("button", { name: "common.cancel" })).toBeNull();
  expect(view.getByLabelText("settings.security.biometric")).toBeEnabled();
});

it("says biometrics could not be turned off", async () => {
  mockVault.isBiometricAvailable = true;
  mockDisableBiometrics.mockRejectedValueOnce(new Error("keystore"));
  const view = await render(<Screen />);

  await toggle(view.getByLabelText("settings.security.biometric"), false);
  await fireEvent.press(
    view.getByText("settings.security.biometricDisableAction"),
  );

  expect(
    await view.findByText("settings.security.biometricDisableError"),
  ).toBeTruthy();
});

it("replaces the recovery key only once the password is confirmed", async () => {
  const view = await render(<Screen />);

  await fireEvent.press(
    view.getByText("settings.security.regenerateRecoveryRow"),
  );
  expect(mockRenewRecoveryKey).not.toHaveBeenCalled();
  await fireEvent.changeText(
    view.getByLabelText("common.password"),
    "test-password",
  );
  await fireEvent.press(
    view.getByText("settings.security.confirmPasswordAction"),
  );

  await waitFor(() => expect(mockRenewRecoveryKey).toHaveBeenCalledTimes(1));
  expect(
    view.queryByText("settings.security.regenerateRecoveryTitle"),
  ).toBeNull();
});

it("confirms a recovery key that was checked", async () => {
  const view = await render(<Screen />);

  await fireEvent.press(view.getByText("settings.security.verifyRecoveryRow"));
  await fireEvent.press(view.getByText("verify-recovery"));

  expect(view.getByText("settings.security.verifyRecoveryValid")).toBeTruthy();
});

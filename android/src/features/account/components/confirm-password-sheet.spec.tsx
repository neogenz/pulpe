import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { ConfirmPasswordSheet } from "./confirm-password-sheet";

const mockInvalid = new Error("invalid credentials");
const mockVerify = jest.fn();

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/auth/auth-error", () => ({
  isInvalidCredentials: (error: unknown) => error === mockInvalid,
}));
jest.mock("@/core/auth/supabase", () => ({
  verifyPassword: (email: string, password: string) =>
    mockVerify(email, password),
}));

const onConfirmed = jest.fn();

async function submit(password: string) {
  const view = await render(
    <PaperProvider>
      <ConfirmPasswordSheet
        isVisible
        onDismiss={jest.fn()}
        email="test@example.com"
        title="title"
        message="message"
        onConfirmed={onConfirmed}
      />
    </PaperProvider>,
  );
  await fireEvent.changeText(view.getByLabelText("common.password"), password);
  await fireEvent.press(
    view.getByText("settings.security.confirmPasswordAction"),
  );
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockVerify.mockResolvedValue(undefined);
  onConfirmed.mockResolvedValue(undefined);
});

it("performs the protected act once the password checks out", async () => {
  await submit("test-password");

  await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
  expect(mockVerify).toHaveBeenCalledWith("test@example.com", "test-password");
});

it("does nothing until a password is typed", async () => {
  await submit("");

  expect(mockVerify).not.toHaveBeenCalled();
});

it("refuses a wrong password without performing the act", async () => {
  mockVerify.mockRejectedValueOnce(mockInvalid);

  const view = await submit("wrong");

  expect(
    await view.findByText("settings.security.confirmPasswordIncorrect"),
  ).toBeTruthy();
  expect(onConfirmed).not.toHaveBeenCalled();
});

it("does not blame the password when the act itself fails", async () => {
  onConfirmed.mockRejectedValueOnce(new Error("server"));

  const view = await submit("test-password");

  expect(await view.findByText("settings.security.recoveryError")).toBeTruthy();
});

import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { translate } from "@/core/i18n/i18n";

import { useOnboardingStore } from "../onboarding-store";
import { PinSetupStep } from "./pin-setup-step";

const mockSetupVaultPin = jest.fn();
const mockSubmit = jest.fn(async () => undefined);

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticCommit: jest.fn(),
  hapticFailure: jest.fn(),
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/observability/analytics-client", () =>
  jest.requireMock("@/core/observability/analytics"),
);
jest.mock("react-native-quick-crypto", () => ({ randomUUID: () => "id" }));
jest.mock("@/core/vault/vault-store", () => ({
  setupVaultPin: (pin: string) => mockSetupVaultPin(pin),
}));
jest.mock("../onboarding-submission", () => ({
  submitOnboarding: () => mockSubmit(),
}));

type View = Awaited<ReturnType<typeof render>>;

async function type(view: View, code: string) {
  for (const digit of code) {
    await fireEvent.press(view.getByRole("button", { name: digit }));
  }
}

async function open() {
  return render(
    <PaperProvider>
      <PinSetupStep />
    </PaperProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSetupVaultPin.mockResolvedValue(undefined);
  useOnboardingStore.setState({
    currentStep: "pinSetup",
    hasCompletedPinSetup: false,
  });
});

it("creates the budget once the code has been typed twice", async () => {
  const view = await open();

  await type(view, "1234");
  expect(view.getByText("vault.confirmPin")).toBeTruthy();
  expect(mockSetupVaultPin).not.toHaveBeenCalled();
  await type(view, "1234");

  await waitFor(() => expect(mockSubmit).toHaveBeenCalledTimes(1));
  expect(mockSetupVaultPin).toHaveBeenCalledWith("1234");
  expect(useOnboardingStore.getState().hasCompletedPinSetup).toBe(true);
});

it("creates nothing when the two codes differ", async () => {
  const view = await open();

  await type(view, "1234");
  await type(view, "4321");

  expect(view.getByText("vault.setup.mismatch")).toBeTruthy();
  expect(mockSetupVaultPin).not.toHaveBeenCalled();
  expect(mockSubmit).not.toHaveBeenCalled();
});

it("starts over without creating the budget when the code cannot be set", async () => {
  mockSetupVaultPin.mockRejectedValueOnce(new Error("server"));
  const view = await open();

  await type(view, "1234");
  await type(view, "1234");

  await waitFor(() => expect(view.getByText("vault.setup.title")).toBeTruthy());
  expect(view.getByText(translate("vault.error"))).toBeTruthy();
  expect(mockSubmit).not.toHaveBeenCalled();
  expect(useOnboardingStore.getState().hasCompletedPinSetup).toBe(false);
});

it("lets the user pick another code before confirming it", async () => {
  const view = await open();

  await type(view, "1234");
  await fireEvent.press(view.getByText("vault.setup.changeCode"));

  expect(view.getByText("vault.setup.title")).toBeTruthy();
});

it("goes back to the preview without setting a code", async () => {
  const view = await open();

  await fireEvent.press(view.getByText("onboarding.pin.back"));

  expect(useOnboardingStore.getState().currentStep).not.toBe("pinSetup");
  expect(mockSetupVaultPin).not.toHaveBeenCalled();
});

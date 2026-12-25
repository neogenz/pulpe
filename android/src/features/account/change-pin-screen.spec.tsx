import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { API_ERROR_CODES } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import ChangePinScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/change-pin";
import { ApiError } from "@/core/api/api-error";

const mockChangeVaultPin = jest.fn();

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticCommit: jest.fn(),
  hapticFailure: jest.fn(),
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock("@/core/vault/vault-store", () => ({
  changeVaultPin: (current: string, next: string) =>
    mockChangeVaultPin(current, next),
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
      <ChangePinScreen />
    </PaperProvider>,
  );
}

const title = (step: string) => `settings.security.changePinTitle.${step}`;

beforeEach(() => {
  jest.clearAllMocks();
  mockChangeVaultPin.mockResolvedValue(undefined);
});

it("changes the code from the current one to the twice-typed new one, then leaves", async () => {
  const view = await open();

  await type(view, "1111");
  expect(view.getByText(title("next"))).toBeTruthy();
  await type(view, "2222");
  expect(view.getByText(title("confirm"))).toBeTruthy();
  await type(view, "2222");

  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  expect(mockChangeVaultPin).toHaveBeenCalledWith("1111", "2222");
});

it("refuses a new code equal to the current one", async () => {
  const view = await open();

  await type(view, "1111");
  await type(view, "1111");

  expect(view.getByText("settings.security.changePinSame")).toBeTruthy();
  expect(view.getByText(title("next"))).toBeTruthy();
});

it("asks for the new code again when the two entries differ, and changes nothing", async () => {
  const view = await open();

  await type(view, "1111");
  await type(view, "2222");
  await type(view, "3333");

  expect(view.getByText("vault.pinMismatch")).toBeTruthy();
  expect(view.getByText(title("next"))).toBeTruthy();
  expect(mockChangeVaultPin).not.toHaveBeenCalled();
});

it.each([
  [
    new ApiError("", API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED, 400, null),
    "settings.security.changePinWrongCurrent",
  ],
  [new Error("offline"), "settings.security.changePinError"],
])(
  "starts over and says why when the server refuses (%#)",
  async (error, message) => {
    mockChangeVaultPin.mockRejectedValueOnce(error);
    const view = await open();

    await type(view, "1111");
    await type(view, "2222");
    await type(view, "2222");

    expect(await view.findByText(message)).toBeTruthy();
    expect(view.getByText(title("current"))).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  },
);

it("cannot be cancelled while the vault is being rewrapped", async () => {
  let finish: () => void = () => undefined;
  mockChangeVaultPin.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const view = await open();

  await type(view, "1111");
  await type(view, "2222");
  await type(view, "2222");
  await fireEvent.press(view.getByText("common.cancel"));
  expect(router.back).not.toHaveBeenCalled();

  finish();
  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
});

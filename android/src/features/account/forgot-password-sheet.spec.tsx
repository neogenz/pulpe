import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import ForgotPasswordScreen from "@/app/(auth)/forgot-password";

const mockBack = jest.fn();
const mockReset = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/auth/supabase", () => ({
  PASSWORD_RESET_REDIRECT_URL: "pulpe://reset",
  supabase: {
    auth: {
      resetPasswordForEmail: (...args: unknown[]) => mockReset(...args),
    },
  },
}));

function screen() {
  return (
    <PaperProvider>
      <ForgotPasswordScreen />
    </PaperProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockReset.mockResolvedValue({ error: null });
});

it("is a sheet over the sign-in screen that closes back to it", async () => {
  const view = await render(screen());

  expect(view.getByTestId("form-modal")).toBeTruthy();
  await fireEvent.press(view.getByTestId("form-modal-close"));

  expect(mockBack).toHaveBeenCalledTimes(1);
});

it("sends the link, then confirms without saying whether the address has an account", async () => {
  const view = await render(screen());

  await fireEvent.changeText(
    view.getByTestId("forgot-email"),
    "lea@exemple.ch",
  );
  await fireEvent.press(view.getByText("auth.forgot.send"));

  await waitFor(() =>
    expect(mockReset).toHaveBeenCalledWith("lea@exemple.ch", {
      redirectTo: "pulpe://reset",
    }),
  );
  expect(await view.findByText("auth.forgot.sentTitle")).toBeTruthy();
  await fireEvent.press(view.getByText("common.backToSignIn"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

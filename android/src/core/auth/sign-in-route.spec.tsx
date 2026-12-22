import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import SignInScreen from "@/app/(auth)/sign-in";

let mockKeyboardHeight = 0;
jest.mock("@/core/ui/keyboard-inset", () => ({
  ...jest.requireActual("@/core/ui/keyboard-inset"),
  useKeyboardHeight: () => mockKeyboardHeight,
}));
jest.mock("expo-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/config/env", () => ({ ENV: {}, isProduction: false }));
jest.mock("@/core/auth/supabase", () => ({ supabase: { auth: {} } }));
jest.mock("@/core/auth/google-sign-in", () => ({
  isGoogleSignInAvailable: false,
  signInWithGoogle: jest.fn(),
}));
jest.mock("@/core/system/system-store", () => ({
  useSystemStore: () => "ok",
}));
jest.mock("@/core/observability/product-events", () => ({
  captureLoginCompleted: jest.fn(),
  captureLoginFailed: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const page = () => (
  <PaperProvider>
    <SignInScreen />
  </PaperProvider>
);

beforeEach(() => {
  mockKeyboardHeight = 0;
});

it("keeps only its title in the header while typing, to leave room for the error and the button", async () => {
  const view = await render(page());
  expect(view.getByText("auth.signIn.subtitle")).toBeOnTheScreen();

  mockKeyboardHeight = 300;
  await view.rerender(page());

  expect(view.getByText("auth.signIn.title")).toBeOnTheScreen();
  expect(view.queryByText("auth.signIn.subtitle")).toBeNull();
});

it("underlines the two legal links, not the « et » between them", async () => {
  const view = await render(page());
  const underline = (text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).textDecorationLine;

  expect(underline("auth.signIn.terms")).toBe("underline");
  expect(underline("auth.signIn.privacy")).toBe("underline");
  expect(underline("common.and")).toBeUndefined();
});

import { act, fireEvent, render } from "@testing-library/react-native";
import { Keyboard, StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import SignInScreen from "@/app/(auth)/sign-in";
import {
  forgetLandingPreference,
  preferSignIn,
} from "@/core/navigation/landing-preference";
import { captureLoginCompleted } from "@/core/observability/product-events";

let mockKeyboardHeight = 0;
const mockGoogle = jest.fn();
jest.mock("@/core/ui/keyboard-inset", () => ({
  ...jest.requireActual("@/core/ui/keyboard-inset"),
  useKeyboardHeight: () => mockKeyboardHeight,
}));
let mockIsFocused = true;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (href: string) => mockPush(href) },
  useIsFocused: () => mockIsFocused,
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/config/env", () => ({ ENV: {}, isProduction: false }));
const mockSignIn = jest.fn();
jest.mock("@/core/auth/supabase", () => ({
  supabase: {
    auth: { signInWithPassword: (input: unknown) => mockSignIn(input) },
  },
}));
jest.mock("@/core/auth/google-sign-in", () => ({
  isGoogleSignInAvailable: true,
  signInWithGoogle: () => mockGoogle(),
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
  jest.clearAllMocks();
  mockKeyboardHeight = 0;
  mockIsFocused = true;
});

it.each(["sign-in-email", "sign-in-password"])(
  "keeps only its title in the header while typing in %s, to leave room for the error and the button",
  async (field) => {
    const view = await render(page());
    expect(view.getByText("auth.signIn.subtitle")).toBeOnTheScreen();

    await fireEvent(view.getByTestId(field), "focus");
    mockKeyboardHeight = 300;
    await view.rerender(page());

    expect(view.getByText("auth.signIn.title")).toBeOnTheScreen();
    expect(view.queryByText("auth.signIn.subtitle")).toBeNull();
  },
);

it("stays still behind « Mot de passe oublié », whose keyboard is not its own", async () => {
  mockIsFocused = false;
  mockKeyboardHeight = 300;
  const view = await render(page());
  const expectStill = () => {
    expect(view.getByText("auth.signIn.subtitle")).toBeOnTheScreen();
    expect(view.getByTestId("keyboard-scroll")).toHaveStyle({
      marginBottom: 0,
    });
  };
  expectStill();

  // The sheet is closed, its keyboard is still on its way down.
  mockIsFocused = true;
  await view.rerender(page());
  expectStill();
});

it("stays still behind « Mot de passe oublié » opened from a field of its own", async () => {
  const view = await render(page());
  const dismiss = jest.spyOn(Keyboard, "dismiss");
  await fireEvent(view.getByTestId("sign-in-email"), "focus");
  await fireEvent.press(view.getByText("auth.signIn.forgotPassword"));
  // Without the caret taken away, the field would not say it is tapped again.
  expect(dismiss).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith("/forgot-password");

  mockIsFocused = false;
  mockKeyboardHeight = 300;
  await view.rerender(page());
  expect(view.getByText("auth.signIn.subtitle")).toBeOnTheScreen();

  mockIsFocused = true;
  await view.rerender(page());
  expect(view.getByText("auth.signIn.subtitle")).toBeOnTheScreen();
});

it("opens « Mot de passe oublié » once for a double tap", async () => {
  const view = await render(page());

  await fireEvent.press(view.getByText("auth.signIn.forgotPassword"));
  await fireEvent.press(view.getByText("auth.signIn.forgotPassword"));

  expect(mockPush).toHaveBeenCalledTimes(1);
});

it("underlines the two legal links, not the « et » between them", async () => {
  const view = await render(page());
  const underline = (text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).textDecorationLine;

  expect(underline("auth.signIn.terms")).toBe("underline");
  expect(underline("auth.signIn.privacy")).toBe("underline");
  expect(underline("common.and")).toBeUndefined();
});

async function submit(email: string, password: string) {
  const view = await render(page());
  await fireEvent.changeText(view.getByTestId("sign-in-email"), email);
  await fireEvent.changeText(view.getByTestId("sign-in-password"), password);
  await act(async () => {
    await fireEvent.press(view.getByTestId("sign-in-submit"));
  });
  return view;
}

it("signs in with the address stripped of its stray spaces", async () => {
  mockSignIn.mockResolvedValue({ error: null });

  await submit(" test@example.com ", "test-password-1");

  expect(mockSignIn).toHaveBeenCalledWith({
    email: "test@example.com",
    password: "test-password-1",
  });
  expect(captureLoginCompleted).toHaveBeenCalledWith("email");
});

it("sends nothing while the form is incomplete", async () => {
  await submit("test@example.com", "");

  expect(mockSignIn).not.toHaveBeenCalled();
});

it.each([
  [{ code: "invalid_credentials" }, "auth.signIn.invalidCredentials"],
  [new Error("offline"), "auth.signIn.error"],
])("says why the sign-in was refused (%#)", async (error, message) => {
  mockSignIn.mockResolvedValue({ error });

  const view = await submit("test@example.com", "test-password-1");

  expect(view.getByText(message)).toBeTruthy();
  expect(captureLoginCompleted).not.toHaveBeenCalled();
});

it("shows the password only on request", async () => {
  const view = await render(page());
  expect(view.getByTestId("sign-in-password").props.secureTextEntry).toBe(true);

  await fireEvent.press(view.getByLabelText("auth.signIn.showPassword"));

  expect(view.getByTestId("sign-in-password").props.secureTextEntry).toBe(
    false,
  );
});

it("brings the address the sign-up refused, which already has an account", async () => {
  preferSignIn("deja@example.com");
  try {
    const view = await render(page());
    expect(view.getByTestId("sign-in-email").props.value).toBe(
      "deja@example.com",
    );
  } finally {
    forgetLandingPreference();
  }
});

async function continueWithGoogle() {
  const view = await render(page());
  await act(async () => {
    await fireEvent.press(view.getByText("auth.signIn.google"));
  });
  return view;
}

it("counts no login when the Google chooser is dismissed", async () => {
  mockGoogle.mockResolvedValue(null);

  await continueWithGoogle();

  expect(captureLoginCompleted).not.toHaveBeenCalled();
});

it("says when Google sign-in fails", async () => {
  mockGoogle.mockRejectedValue(new Error("play services"));

  const view = await continueWithGoogle();

  expect(view.getByText("auth.signIn.googleError")).toBeTruthy();
});

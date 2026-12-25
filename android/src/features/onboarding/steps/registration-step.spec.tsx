import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { AUTH_ISSUE_CODES, AuthIssueError } from "@/core/auth/auth-error";
import { signUpWithEmail } from "@/core/auth/sign-up";
import { useLandingPreference } from "@/core/navigation/landing-preference";

import { RegistrationStep } from "./registration-step";

const mockReplace = jest.fn();
const mockResetOnboarding = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr-CH", t: (key: string) => key }),
}));
jest.mock("@/core/auth/sign-up", () => ({ signUpWithEmail: jest.fn() }));
jest.mock("@/core/observability/product-events", () => ({
  captureSignupFailed: jest.fn(),
}));
jest.mock("../onboarding-analytics", () => ({
  captureEmailSignupStarted: jest.fn(),
  captureSignupCompleted: jest.fn(),
}));
jest.mock("../components/step-scaffold", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    StepScaffold: (props: {
      onContinue: () => void;
      children: React.ReactNode;
    }) => (
      <View>
        {props.children}
        <Pressable onPress={props.onContinue}>
          <Text>continue</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("../onboarding-store", () => ({
  useOnboardingStore: (select: (state: unknown) => unknown) =>
    select({ email: "camille@example.org", firstName: "Camille" }),
  configureEmailUser: jest.fn(),
  goToNextStep: jest.fn(),
  resetOnboarding: () => mockResetOnboarding(),
  setEmail: jest.fn(),
}));
jest.mock("../onboarding-selectors", () => ({ hasAccount: () => false }));

jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => <Text>{`icon:${name}`}</Text>,
  };
});

const renderStep = () =>
  render(
    <PaperProvider>
      <RegistrationStep onExit={jest.fn()} />
    </PaperProvider>,
  );

beforeEach(() => jest.clearAllMocks());

// Sign-in is only mounted once no run is active: the run ends before the move
// (`vault-routing.spec.tsx` drives it on the real router).
it("offers to sign in when the address already has an account", async () => {
  jest
    .mocked(signUpWithEmail)
    .mockRejectedValue(new AuthIssueError(AUTH_ISSUE_CODES.ACCOUNT_EXISTS));
  const view = await renderStep();

  await fireEvent.press(view.getByText("continue"));
  await waitFor(() =>
    expect(view.getByText("onboarding.registration.exists")).toBeTruthy(),
  );

  await fireEvent.press(
    view.getByText("onboarding.registration.signInInstead"),
  );
  expect(mockReplace).toHaveBeenCalledWith("/sign-in");
  expect(mockResetOnboarding.mock.invocationCallOrder[0]).toBeLessThan(
    mockReplace.mock.invocationCallOrder[0],
  );
  expect(useLandingPreference.getState()).toEqual({
    prefersSignIn: true,
    signInEmail: "camille@example.org",
  });
});

it("says only that the account could not be created for any other failure, with no way on", async () => {
  jest.mocked(signUpWithEmail).mockRejectedValue(new Error("boom"));
  const view = await renderStep();

  await fireEvent.press(view.getByText("continue"));
  await waitFor(() =>
    expect(view.getByText("onboarding.registration.error")).toBeTruthy(),
  );
  expect(view.queryByText("onboarding.registration.signInInstead")).toBeNull();
});

it("takes its tick off an address that was just refused", async () => {
  jest
    .mocked(signUpWithEmail)
    .mockRejectedValue(new AuthIssueError(AUTH_ISSUE_CODES.ACCOUNT_EXISTS));
  const view = await renderStep();
  expect(view.getByText("icon:check")).toBeTruthy();

  await fireEvent.press(view.getByText("continue"));
  await waitFor(() =>
    expect(view.getByText("onboarding.registration.exists")).toBeTruthy(),
  );

  expect(view.queryByText("icon:check")).toBeNull();
});

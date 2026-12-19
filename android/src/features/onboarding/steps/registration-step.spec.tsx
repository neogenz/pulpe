import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { AUTH_ISSUE_CODES, AuthIssueError } from "@/core/auth/auth-error";
import { signUpWithEmail } from "@/core/auth/sign-up";

import { RegistrationStep } from "./registration-step";

const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr-CH", t: (key: string) => key }),
}));
jest.mock("@/core/auth/sign-up", () => ({ signUpWithEmail: jest.fn() }));
jest.mock("@/core/navigation/landing-preference", () => ({
  preferSignIn: jest.fn(),
}));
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
  setEmail: jest.fn(),
}));
jest.mock("../onboarding-selectors", () => ({ hasAccount: () => false }));

const renderStep = () =>
  render(
    <PaperProvider>
      <RegistrationStep onExit={jest.fn()} />
    </PaperProvider>,
  );

beforeEach(() => jest.clearAllMocks());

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
  expect(mockReplace).toHaveBeenCalledWith({
    pathname: "/sign-in",
    params: { email: "camille@example.org" },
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

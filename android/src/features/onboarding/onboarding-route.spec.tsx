import { act, fireEvent, render } from "@testing-library/react-native";
import { AppState, BackHandler } from "react-native";
import { PaperProvider } from "react-native-paper";

import OnboardingRoute from "@/app/(onboarding)/index";
import {
  captureOnboardingAbandoned,
  captureOnboardingPaused,
  captureOnboardingResumedFromBackground,
} from "@/features/onboarding/onboarding-analytics";
import { useOnboardingStore } from "@/features/onboarding/onboarding-store";
import { useSubmissionStore } from "@/features/onboarding/onboarding-submission";

const mockReplace = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/observability/analytics-client", () =>
  jest.requireMock("@/core/observability/analytics"),
);
jest.mock("@/features/onboarding/onboarding-analytics", () => ({
  ...jest.requireActual("@/features/onboarding/onboarding-analytics"),
  captureOnboardingAbandoned: jest.fn(),
  captureOnboardingPaused: jest.fn(),
  captureOnboardingResumedFromBackground: jest.fn(),
}));
jest.mock("react-native-quick-crypto", () => ({ randomUUID: () => "id" }));
jest.mock("@/core/ui/notice", () => ({ Notice: () => null }));
jest.mock("@/features/onboarding/components/submission-overlay", () => ({
  SubmissionOverlay: () => null,
}));
jest.mock("@/features/onboarding/onboarding-submission", () => {
  const { create } = jest.requireActual("zustand");
  return { useSubmissionStore: create(() => ({ status: "idle" })) };
});
jest.mock("@/features/onboarding/steps/budget-preview-step", () => ({
  BudgetPreviewStep: () => null,
}));
jest.mock("@/features/onboarding/steps/charges-step", () => ({
  ChargesStep: () => null,
}));
jest.mock("@/features/onboarding/steps/first-name-step", () => ({
  FirstNameStep: () => null,
}));
jest.mock("@/features/onboarding/steps/income-step", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    IncomeStep: ({ onExit }: { onExit: () => void }) => (
      <Text onPress={onExit}>income-step</Text>
    ),
  };
});
jest.mock("@/features/onboarding/steps/pin-setup-step", () => ({
  PinSetupStep: () => null,
}));
jest.mock("@/features/onboarding/steps/registration-step", () => ({
  RegistrationStep: () => null,
}));
jest.mock("@/features/onboarding/steps/savings-step", () => ({
  SavingsStep: () => null,
}));
jest.mock("@/features/onboarding/steps/welcome-step", () => ({
  WelcomeStep: () => null,
}));

let pressBack: () => boolean | null | undefined = () => undefined;
let changeAppState: (state: "background" | "active") => void = () => undefined;

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, listener) => {
      pressBack = () => listener({} as never);
      return { remove: () => undefined };
    });
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((_event, listener) => {
      changeAppState = listener;
      return { remove: () => undefined } as never;
    });
  useSubmissionStore.setState({ status: "idle" });
});

async function open(
  answers: Partial<ReturnType<typeof useOnboardingStore.getState>>,
) {
  useOnboardingStore.setState({
    currentStep: "income",
    editReturnStep: null,
    isSocialAuth: false,
    wasEmailRegistered: false,
    monthlyIncome: 5000,
    ...answers,
  });
  return render(
    <PaperProvider>
      <OnboardingRoute />
    </PaperProvider>,
  );
}

async function back() {
  let isHandled: boolean | null | undefined;
  await act(async () => {
    isHandled = pressBack();
  });
  return isHandled;
}

/** A run whose first step after welcome is the one on screen: back would leave. */
const atFirstStep = () => ({
  currentStep: "income" as const,
  isSocialAuth: true,
  socialProvidedName: true,
});

it("leaves Back to the system on the welcome screen", async () => {
  await open({ currentStep: "welcome" });

  expect(await back()).toBe(false);
});

it("steps back one question on Back, keeping the answers", async () => {
  await open({});

  expect(await back()).toBe(true);
  expect(useOnboardingStore.getState().currentStep).toBe("registration");
  expect(useOnboardingStore.getState().monthlyIncome).toBe(5000);
});

it("asks before leaving from the first question, and keeps everything when refused", async () => {
  const view = await open(atFirstStep());

  await back();
  expect(view.getByText("onboarding.exit.title")).toBeTruthy();
  await fireEvent.press(view.getByText("common.cancel"));

  expect(view.queryByText("onboarding.exit.title")).toBeNull();
  expect(useOnboardingStore.getState().monthlyIncome).toBe(5000);
  expect(mockReplace).not.toHaveBeenCalled();
});

it("wipes the answers and returns to the landing decision once leaving is confirmed", async () => {
  const view = await open(atFirstStep());

  await fireEvent.press(view.getByText("income-step"));
  await fireEvent.press(view.getByText("onboarding.exit.leave"));

  expect(mockReplace).toHaveBeenCalledWith("/");
  expect(useOnboardingStore.getState().monthlyIncome).toBeNull();
  expect(useOnboardingStore.getState().currentStep).toBe("welcome");
  expect(captureOnboardingAbandoned).toHaveBeenCalledWith(
    expect.objectContaining({ currentStep: "income" }),
  );
});

it("ignores Back while the budget is being created", async () => {
  useSubmissionStore.setState({ status: "submitting" });
  await open({});

  expect(await back()).toBe(true);
  expect(useOnboardingStore.getState().currentStep).toBe("income");
});

it("records a pause and a return when the app leaves the screen", async () => {
  await open({});

  await act(async () => changeAppState("background"));
  await act(async () => changeAppState("active"));

  expect(captureOnboardingPaused).toHaveBeenCalledWith(
    expect.objectContaining({ currentStep: "income" }),
    false,
  );
  expect(captureOnboardingResumedFromBackground).toHaveBeenCalledTimes(1);
});

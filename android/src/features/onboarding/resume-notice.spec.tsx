import { act, render } from "@testing-library/react-native";
import type { ViewStyle } from "react-native";

import OnboardingRoute from "@/app/(onboarding)/index";
import { useOnboardingStore } from "@/features/onboarding/onboarding-store";

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: jest.fn() }) }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("react-native-quick-crypto", () => ({ randomUUID: () => "id" }));
jest.mock("@/core/ui/confirm-alert", () => ({ ConfirmAlert: () => null }));
const mockNotice = jest.fn((_props: { wrapperStyle?: ViewStyle }) => null);
jest.mock("@/core/ui/notice", () => ({
  Notice: (props: { wrapperStyle?: ViewStyle }) => mockNotice(props),
}));
jest.mock("@/features/onboarding/components/submission-overlay", () => ({
  SubmissionOverlay: () => null,
}));
jest.mock("@/features/onboarding/onboarding-submission", () => {
  const state = { status: "idle" };
  return {
    useSubmissionStore: Object.assign(
      (select: (value: typeof state) => unknown) => select(state),
      { getState: () => state },
    ),
  };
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
jest.mock("@/features/onboarding/steps/income-step", () => ({
  IncomeStep: () => null,
}));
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

it("lifts the resume notice above « Continuer », but not over the code pad", async () => {
  useOnboardingStore.setState({ currentStep: "income" });
  await render(<OnboardingRoute />);
  const bottom = () => mockNotice.mock.lastCall?.[0].wrapperStyle?.bottom;

  expect(bottom()).toBeGreaterThan(0);

  await act(async () => {
    useOnboardingStore.setState({ currentStep: "pinSetup" });
  });

  expect(bottom()).toBeUndefined();
});

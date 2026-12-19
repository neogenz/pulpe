import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import type { OnboardingState } from "../onboarding-state";

import { BudgetPreviewStep } from "./budget-preview-step";

const mockJump = jest.fn();
let mockState: Partial<OnboardingState> = {};

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr-CH",
    t: (key: string, params?: { amount?: string }) =>
      params?.amount === undefined ? key : `${key} ${params.amount}`,
  }),
}));
// The frame, its keyboard handling and the header are covered by their own spec.
jest.mock("../components/step-scaffold", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    StepScaffold: (props: {
      ctaLabel: string;
      title: string;
      hero: React.ReactNode;
      children: React.ReactNode;
    }) => (
      <View>
        {props.hero}
        <Text>{props.title}</Text>
        {props.children}
        <Text>{props.ctaLabel}</Text>
      </View>
    ),
  };
});
jest.mock("../onboarding-store", () => ({
  useOnboardingStore: () => mockState,
  goToNextStep: jest.fn(),
  jumpToStepForEdit: (step: string) => mockJump(step),
}));
jest.mock("../onboarding-submission", () => ({ submitOnboarding: jest.fn() }));

function show(state: Partial<OnboardingState>) {
  mockState = {
    firstName: "Camille",
    currency: "CHF",
    housingCosts: null,
    healthInsurance: null,
    phonePlan: null,
    transportCosts: null,
    leasingCredit: null,
    customTransactions: [],
    ...state,
  };
  return render(
    <PaperProvider>
      <BudgetPreviewStep onExit={jest.fn()} />
    </PaperProvider>,
  );
}

const saving = (amount: number) => ({
  id: "s",
  amount,
  type: "saving" as const,
  name: "Épargne",
  expenseType: "fixed" as const,
  isRecurring: true,
});

beforeEach(() => mockJump.mockClear());

it("closes on a start button and the template caption when the month holds", async () => {
  const view = await show({ monthlyIncome: 6200, housingCosts: 1850 });

  expect(view.getByText("onboarding.preview.start")).toBeTruthy();
  expect(view.getByText("onboarding.preview.template")).toBeTruthy();
  expect(view.queryByText("onboarding.preview.reviewSavings")).toBeNull();
});

it("sends a short month back to the savings that overflow it", async () => {
  const view = await show({
    monthlyIncome: 6200,
    housingCosts: 3500,
    customTransactions: [saving(3200)],
  });

  expect(view.getByText("onboarding.preview.refine")).toBeTruthy();
  expect(view.queryByText("onboarding.preview.template")).toBeNull();
  expect(
    view.getByText(/onboarding\.preview\.deficit\.savings .*CHF/),
  ).toBeTruthy();

  await fireEvent.press(view.getByText("onboarding.preview.reviewSavings"));
  expect(mockJump).toHaveBeenCalledWith("savings");
});

it("sends it back to the charges when they alone pass the income", async () => {
  const view = await show({ monthlyIncome: 2000, housingCosts: 2500 });

  expect(view.getByText("onboarding.preview.deficit.charges")).toBeTruthy();
  await fireEvent.press(view.getByText("onboarding.preview.reviewCharges"));
  expect(mockJump).toHaveBeenCalledWith("charges");
});

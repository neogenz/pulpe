import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoalPlanMonth, SavingsGoalProgress } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { GoalPlanSimulatorSheet } from "./goal-plan-simulator-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock("@/core/ui/amount-field", () => ({ AmountField: () => null }));
jest.mock("@/core/ui/sheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      isVisible,
      children,
      footer,
    }: {
      isVisible: boolean;
      children: React.ReactNode;
      footer: React.ReactNode;
    }) =>
      isVisible ? (
        <View>
          {children}
          {footer}
        </View>
      ) : null,
  };
});
jest.mock("./plan-chart", () => ({ PlanChart: () => null }));
jest.mock("../../goal-impact", () => ({
  useAvailableAfterSaving: () => null,
}));
jest.mock("../../goals-queries", () => ({
  useApplySavingsGoalPlan: () => ({
    mutate: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
  }),
}));
jest.mock("./goal-plan-apply-recap", () => ({
  GoalPlanApplyRecap: () => null,
}));

function planMonth(month: number, year: number): SavingsGoalPlanMonth {
  return {
    month,
    year,
    state: "future",
    isLocked: false,
    isContributionEligible: true,
    hasBudget: false,
    isProvisionable: true,
    plannedAmount: 0,
    confirmedAmount: 0,
    plannedCumulative: 0,
    confirmedCumulative: 0,
    lines: [],
  };
}

const months = [planMonth(12, 2026), planMonth(1, 2027), planMonth(2, 2027)];
const progress = {
  goalId: "22222222-2222-4222-8222-222222222222",
  status: "ACTIVE",
  targetAmount: 1200,
  initialAmount: 0,
  targetDate: null,
  months,
} as unknown as SavingsGoalProgress;

async function setup(targetDate: string | null = null) {
  return render(
    <PaperProvider>
      <GoalPlanSimulatorSheet
        isVisible
        onDismiss={jest.fn()}
        goalId={progress.goalId}
        goalName="Voyage"
        progress={{ ...progress, targetDate }}
        currency="CHF"
        payDayOfMonth={null}
        onApplied={jest.fn()}
      />
    </PaperProvider>,
  );
}

describe("GoalPlanSimulatorSheet", () => {
  it("sets every month to the amount of the chip that reaches the target", async () => {
    const view = await setup();

    // 3 months to fill 1200: 400 a month just gets there.
    expect(view.getByText("goals.simulator.required")).toBeTruthy();
    expect(
      view.getByText(/goals\.simulator\.apply:\{"count":0\}/),
    ).toBeTruthy();

    await fireEvent.press(view.getByText(/^400/));

    expect(
      view.getByText(/goals\.simulator\.apply:\{"count":3\}/),
    ).toBeTruthy();
    expect(view.getByText(/goals\.simulator\.verdict\.attained/)).toBeTruthy();
  });

  it("moves the same figure from the slider's accessibility actions", async () => {
    const view = await setup();

    await fireEvent(
      view.getByLabelText("goals.simulator.amountAccessibility"),
      "accessibilityAction",
      { nativeEvent: { actionName: "increment" } },
    );

    expect(
      view.getByText(/goals\.simulator\.apply:\{"count":3\}/),
    ).toBeTruthy();
  });

  it("says « en avance » when the plan reaches the target before its deadline", async () => {
    const early = await setup("2027-06-30");
    await fireEvent.press(early.getByText(/^400/));
    expect(
      early.getByText(/verdict\.attainedEarly.*"février 2027"/),
    ).toBeTruthy();

    const onTime = await setup("2027-02-20");
    await fireEvent.press(onTime.getByText(/^400/));
    expect(onTime.getByText(/verdict\.attained:/)).toBeTruthy();
  });
});

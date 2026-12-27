import { act, fireEvent, render } from "@testing-library/react-native";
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
jest.mock("@/core/ui/amount-field", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    // Pressing a month's field types 100 into it; a test sends it another amount.
    AmountField: ({
      label,
      amount,
      placeholder,
      onChange,
    }: {
      label: string;
      amount: number;
      placeholder: string;
      onChange: (amount: number | null) => void;
    }) => (
      <Text
        accessibilityHint={placeholder}
        onPress={(typed: unknown) =>
          onChange(typed === null || typeof typed === "number" ? typed : 100)
        }
      >{`${label}=${amount}`}</Text>
    ),
  };
});
jest.mock("@/core/ui/sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      isVisible,
      children,
      footer,
      onDismiss,
    }: {
      onDismiss: () => void;
      isVisible: boolean;
      children: React.ReactNode;
      footer: React.ReactNode;
    }) =>
      isVisible ? (
        <View>
          <Text onPress={onDismiss}>sheet:dismiss</Text>
          {children}
          {footer}
        </View>
      ) : null,
  };
});
jest.mock("./plan-chart", () => ({ PlanChart: () => null }));
jest.mock("../../goal-impact", () => ({
  useAvailableAfterSaving: (
    { month, year }: { month: number; year: number },
    increase: number,
  ) =>
    increase === 0
      ? { before: 1000, after: 1000, delta: 0, tone: "neutral" }
      : {
          before: year * 100 + month,
          after: year * 100 + month - increase,
          delta: -increase,
          tone: "over",
        },
}));
const mockApply = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};
jest.mock("../../goals-queries", () => ({
  useApplySavingsGoalPlan: () => mockApply,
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
    projectedCumulative: 0,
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

const onApplied = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockApply.isError = false;
});

async function setup(
  targetDate: string | null = null,
  planMonths: SavingsGoalPlanMonth[] = months,
) {
  return render(
    <PaperProvider>
      <GoalPlanSimulatorSheet
        isVisible
        onDismiss={jest.fn()}
        goalId={progress.goalId}
        goalName="Voyage"
        progress={{ ...progress, targetDate, months: planMonths }}
        currency="CHF"
        payDayOfMonth={null}
        onApplied={onApplied}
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
    // Every month loses the same: one block speaks for all of them.
    expect(
      view.getByText(
        'goals.simulator.thenEach:{"amount":"400","last":"février"}',
      ),
    ).toBeTruthy();
  });

  it("steps the slider from a plan in centimes to a whole amount", async () => {
    const view = await setup(
      null,
      months.map((month) => ({
        ...month,
        hasBudget: true,
        isProvisionable: false,
        plannedAmount: 333.34,
        lines: [
          { budgetLineId: `line-${month.month}`, amount: 333.34 },
        ] as SavingsGoalPlanMonth["lines"],
      })),
    );
    expect(view.getAllByText(/=333\.34$/)).toHaveLength(3);
    // What an emptied month goes back to, so its field never reads zero.
    expect(view.getAllByHintText("333.34")).toHaveLength(3);

    await fireEvent(
      view.getByLabelText("goals.simulator.amountAccessibility"),
      "accessibilityAction",
      { nativeEvent: { actionName: "increment" } },
    );

    expect(view.getAllByText(/=343$/)).toHaveLength(3);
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

  it("writes the plan only once the recap is confirmed", async () => {
    const view = await setup();
    await fireEvent.press(view.getByText(/^400/));
    await fireEvent.press(view.getByText(/simulator\.apply:/));
    expect(mockApply.mutate).not.toHaveBeenCalled();
    expect(view.getByText("goals.recap.targetPassed")).toBeTruthy();

    await fireEvent.press(view.getByText("goals.recap.confirm"));

    const [variables, { onSuccess }] = mockApply.mutate.mock.calls[0];
    expect(variables).toEqual({
      goalId: progress.goalId,
      plan: {
        monthAdjustments: [],
        missingMonthAdjustments: months.map(({ month, year }) => ({
          month,
          year,
          amount: 400,
        })),
      },
    });
    expect(onApplied).not.toHaveBeenCalled();
    await act(() => onSuccess());
    expect(onApplied).toHaveBeenCalled();
  });

  it("says the plan was not written when the request fails", async () => {
    mockApply.isError = true;
    const view = await setup();
    await fireEvent.press(view.getByText(/^400/));

    await fireEvent.press(view.getByText(/simulator\.apply:/));

    expect(view.getByText("goals.recap.error")).toBeTruthy();
  });

  it("changes one month alone and leaves a closed month out of reach", async () => {
    const closed = {
      ...planMonth(11, 2026),
      state: "past" as const,
      isLocked: true,
      isProvisionable: false,
    };
    const view = await setup(null, [closed, ...months]);
    expect(view.getByText("goals.simulator.alreadyClosed")).toBeTruthy();

    await fireEvent.press(view.getByText(/^Janvier 2027.*=0$/));

    expect(view.getByText(/simulator\.apply:\{"count":1\}/)).toBeTruthy();
    expect(view.getByText(/^Janvier 2027.*=100$/)).toBeTruthy();
  });

  it.each(["goals.simulator.reset", "sheet:dismiss"])(
    "forgets the tried amounts on « %s »",
    async (control) => {
      const view = await setup();
      await fireEvent.press(view.getByText(/^400/));

      await fireEvent.press(view.getByText(control));

      expect(view.getByText(/simulator\.apply:\{"count":0\}/)).toBeTruthy();
      expect(mockApply.mutate).not.toHaveBeenCalled();
    },
  );

  it("spreads what is left to save over the open months", async () => {
    const view = await setup();

    await fireEvent.press(
      view.getByText('goals.simulator.redistribute:{"amount":"400"}'),
    );

    expect(view.getByText(/^Décembre 2026.*=400$/)).toBeTruthy();
    expect(view.getByText(/simulator\.apply:\{"count":3\}/)).toBeTruthy();
  });

  it("keeps the month just typed when the rest is spread", async () => {
    const view = await setup();
    await fireEvent.press(view.getByText(/^Décembre 2026.*=0$/));

    await fireEvent.press(
      view.getByText('goals.simulator.redistribute:{"amount":"550"}'),
    );

    expect(view.getByText(/^Décembre 2026.*=100$/)).toBeTruthy();
    expect(view.getByText(/^Janvier 2027.*=550$/)).toBeTruthy();
    expect(view.getByText(/^Février 2027.*=550$/)).toBeTruthy();
  });

  it.each([
    ["emptied after its last digit", 5, null],
    ["put back to what the plan holds", 100, 0],
  ])("spreads the rest over a month %s", async (_, typed, last) => {
    const view = await setup();
    await fireEvent(view.getByText(/^Décembre 2026.*=0$/), "press", typed);
    await fireEvent(
      view.getByText(new RegExp(`^Décembre 2026.*=${typed}$`)),
      "press",
      last,
    );

    await fireEvent.press(
      view.getByText('goals.simulator.redistribute:{"amount":"400"}'),
    );

    for (const name of [
      /^Décembre.*=400$/,
      /^Janvier.*=400$/,
      /^Février.*=400$/,
    ])
      expect(view.getByText(name)).toBeTruthy();
  });

  it("offers nothing to spread once every month is typed", async () => {
    const view = await setup();
    for (const name of [/^Décembre.*=0$/, /^Janvier.*=0$/, /^Février.*=0$/]) {
      await fireEvent.press(view.getByText(name));
    }

    expect(view.queryByText(/^goals\.simulator\.redistribute/)).toBeNull();
  });

  it("says the amounts vary instead of a figure no month holds", async () => {
    const view = await setup();
    expect(view.queryByText("goals.simulator.varied")).toBeNull();

    await fireEvent.press(view.getByText(/^Janvier 2027.*=0$/));

    expect(view.getByText("goals.simulator.varied")).toBeTruthy();
    expect(
      view.getByLabelText("goals.simulator.amountAccessibility").props
        .accessibilityValue,
    ).toEqual({ text: "goals.simulator.varied" });
  });

  it("shows the disponible of the first month that changes", async () => {
    const view = await setup();
    expect(view.queryByText(/availableOf/)).toBeNull();

    await fireEvent.press(view.getByText(/^Janvier 2027.*=0$/));

    expect(view.getByText(/availableOf.*janvier/)).toBeTruthy();
    expect(view.getByText("202’601")).toBeTruthy();
    expect(view.queryByText(/thenEach/)).toBeNull();
  });

  it("skips a month whose pointed savings already cover the change", async () => {
    const held = { ...months[0], plannedAmount: 200, confirmedAmount: 1000 };
    const view = await setup(null, [held, months[1], months[2]]);

    // 1000 of 1200 already there: 100 in each of the two others.
    await fireEvent.press(view.getByText(/^100/));

    expect(
      view.getByText(/goals\.simulator\.apply:\{"count":3\}/),
    ).toBeTruthy();
    expect(view.getByText(/availableOf.*janvier/)).toBeTruthy();
    expect(view.queryByText(/thenEach/)).toBeNull();
  });

  it("takes from the disponible only what the month does not hold yet", async () => {
    const held = { ...months[0], plannedAmount: 200, confirmedAmount: 300 };
    const view = await setup(null, [held, months[1], months[2]]);

    await fireEvent.press(view.getByText(/^400/));

    // 100 less than the mocked 202'612: 300 of the 400 are already pointed.
    expect(view.getByText("202’512")).toBeTruthy();
  });

  it("names the months the amount covers only when they follow each other", async () => {
    const whole = await setup();
    expect(whole.getByText(/eachMonth:.*décembre.*février/)).toBeTruthy();

    const frozen = {
      ...planMonth(1, 2027),
      isLocked: true,
      isProvisionable: false,
    };
    const broken = await setup(null, [months[0], frozen, months[2]]);
    expect(broken.getByText("goals.simulator.eachMonthPlain")).toBeTruthy();

    const single = await setup(null, [months[2]]);
    expect(single.getByText("goals.simulator.eachMonthPlain")).toBeTruthy();
  });
});

import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoalProgress } from "pulpe-shared";
import { StyleSheet } from "react-native";

import { GoalProgressCard } from "./goal-progress-card";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      options === undefined ? key : `${key} ${JSON.stringify(options)}`,
  }),
}));

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));

afterEach(() => {
  mockFontScale = 1;
});

const progress: SavingsGoalProgress = {
  goalId: "2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f",
  status: "ACTIVE",
  startDate: null,
  targetAmount: 1000,
  targetDate: "2026-11-30",
  plannedCumulative: 500,
  plannedProjection: 1000,
  confirmed: 250,
  achievementPercent: 25,
  monthsElapsed: 2,
  monthsRemaining: 2,
  isOverdue: false,
  pace: 250,
  confirmedPace: 125,
  required: 375,
  projected: 750,
  paceStatus: "behind",
  suggestCompletion: false,
  linkedLineCount: 4,
  cumulativeGap: 250,
  estimatedCompletion: null,
  initialAmount: 0,
  months: [],
  originalTargetAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
};

it("says the percent, the pace and the months still to run", async () => {
  const view = await render(
    <GoalProgressCard progress={progress} status="ACTIVE" currency="CHF" />,
  );

  expect(view.getByText("25 %")).toBeTruthy();
  expect(view.getByText(/goals\.hero\.paceLine/)).toBeTruthy();
  expect(view.getByText(/goals\.hero\.captionTarget/)).toBeTruthy();
  expect(view.getByText(/goals\.hero\.monthsLeft/)).toBeTruthy();
});

it("lets the pace go under the percent rather than run into it at a large text size", async () => {
  const view = await render(
    <GoalProgressCard progress={progress} status="ACTIVE" currency="CHF" />,
  );

  expect(view.getByText("25 %").parent).toHaveStyle({ flexWrap: "wrap" });
});

it.each([
  { fontScale: 1, flexWrap: undefined },
  { fontScale: 1.5, flexWrap: "wrap" },
])(
  "lets the link go under the caption only at a large text size ($fontScale)",
  async ({ fontScale, flexWrap }) => {
    mockFontScale = fontScale;
    const view = await render(
      <GoalProgressCard
        progress={progress}
        status="ACTIVE"
        currency="CHF"
        onAdjustPlan={jest.fn()}
      />,
    );
    const row = view.getByText(/goals\.hero\.captionTarget/).parent;

    expect(StyleSheet.flatten(row?.props.style).flexWrap).toBe(flexWrap);
  },
);

it("offers to adjust the plan only where it can be adjusted", async () => {
  const onAdjustPlan = jest.fn();
  const view = await render(
    <GoalProgressCard
      progress={progress}
      status="ACTIVE"
      currency="CHF"
      onAdjustPlan={onAdjustPlan}
    />,
  );

  await fireEvent.press(view.getByTestId("goal-adjust-plan"));
  expect(onAdjustPlan).toHaveBeenCalledTimes(1);
  await view.rerender(
    <GoalProgressCard progress={progress} status="ACTIVE" currency="CHF" />,
  );
  expect(view.queryByTestId("goal-adjust-plan")).toBeNull();
});

it("drops the note and the pace on a goal that is late, and says what is missing", async () => {
  const view = await render(
    <GoalProgressCard
      progress={{ ...progress, isOverdue: true }}
      status="ACTIVE"
      currency="CHF"
    />,
  );

  expect(view.getByText(/goals\.hero\.short/)).toBeTruthy();
  expect(view.queryByText(/goals\.hero\.monthsLeft/)).toBeNull();
  expect(view.queryByText(/goals\.hero\.paceLine/)).toBeNull();
});

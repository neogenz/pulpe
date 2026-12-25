import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoal, SavingsGoalProgress } from "pulpe-shared";
import { StyleSheet } from "react-native";

import { GoalTile, NewGoalTile } from "./goal-tile";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      options === undefined
        ? key
        : `${key}:${Object.values(options).join("|")}`,
  }),
}));

const goal = {
  id: "g1",
  name: "Voyage au Japon",
  status: "ACTIVE",
  targetAmount: 6000,
  targetDate: "2027-06-30",
} as SavingsGoal;

const progress = (overrides: Partial<SavingsGoalProgress> = {}) =>
  ({
    confirmed: 2500,
    achievementPercent: 42,
    isOverdue: false,
    suggestCompletion: false,
    months: [],
    ...overrides,
  }) as SavingsGoalProgress;

it("fills from the bottom to the share of the target reached", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress()}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(
    StyleSheet.flatten(
      view.getByTestId("goal-tile-fill", { includeHiddenElements: true }).props
        .style,
    ).height,
  ).toBe("42%");
});

it("reads the line under the name with the rest of the tile", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress({ isOverdue: true })}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(
    view.getByLabelText(
      "Voyage au Japon, goals.list.fact.overdue:juin, 2’500 goals.list.ofTarget:6’000",
    ),
  ).toBeTruthy();
});

it("draws an empty tile, with no fill, for a goal that has nothing yet", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress({ confirmed: 0, achievementPercent: 0 })}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(
    view.queryByTestId("goal-tile-fill", { includeHiddenElements: true }),
  ).toBeNull();
});

it("shows and reads no amount until its progress is known", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={undefined}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(view.queryByText("0")).toBeNull();
  expect(view.getByLabelText("Voyage au Japon, Juin 2027")).toBeTruthy();
  // The line keeps its height for the amount to come.
  expect(view.getByText(" ", { normalizer: (text) => text })).toBeTruthy();
});

it("never fills past the tile when the target is exceeded", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress({ achievementPercent: 130 })}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(
    StyleSheet.flatten(
      view.getByTestId("goal-tile-fill", { includeHiddenElements: true }).props
        .style,
    ).height,
  ).toBe("100%");
});

it("names the goal, what is saved with no currency, and the target", async () => {
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress()}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(view.getByText("Voyage au Japon")).toBeTruthy();
  expect(view.getByText("2’500")).toBeTruthy();
  expect(view.getByText("goals.list.ofTarget:6’000")).toBeTruthy();
  expect(view.getByText("Juin 2027")).toBeTruthy();
});

// Beside the text, the chevron left Android a width too short for the last word.
it("draws the chevron inside the months to plan, which take the tile's width", async () => {
  const months = [3, 4, 5, 6].map((month) => ({
    month,
    year: 2027,
    lines: [],
  }));
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress({
        months: months as unknown as SavingsGoalProgress["months"],
      })}
      currency="CHF"
      onPress={jest.fn()}
    />,
  );

  expect(view.getByText(/^goals\.list\.fact\.toPlan:4/)).toHaveTextContent(
    "goals.list.fact.toPlan:4\u{F0142}",
  );
});

it("opens the goal when pressed", async () => {
  const onPress = jest.fn();
  const view = await render(
    <GoalTile
      goal={goal}
      progress={progress()}
      currency="CHF"
      onPress={onPress}
    />,
  );

  await fireEvent.press(view.getByTestId("goal-row-g1"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("offers a new goal from the last tile", async () => {
  const onPress = jest.fn();
  const view = await render(<NewGoalTile onPress={onPress} />);

  expect(view.getByText("goals.list.newGoal")).toBeTruthy();
  await fireEvent.press(view.getByTestId("goal-tile-new"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

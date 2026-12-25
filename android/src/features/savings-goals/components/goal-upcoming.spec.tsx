import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoalPlanMonth } from "pulpe-shared";

import type { MonthRun, UpcomingItem } from "../goal-presentation";
import { GoalUpcoming } from "./goal-upcoming";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) => key,
  }),
}));

const run = (title: string, amount: number | null): MonthRun => ({
  kind: "planned",
  months: [{ month: 1, year: 2027 } as SavingsGoalPlanMonth],
  title,
  subtitle: "6 mois prévus",
  amount,
});

const item = (id: string, value: MonthRun): UpcomingItem => ({
  id,
  sortKey: 0,
  kind: "months",
  run: value,
});

const props = {
  title: "À venir",
  testID: "goal-upcoming",
  currency: "CHF" as const,
  hasWithdrawalsFailed: false,
  onRetry: jest.fn(),
};

beforeEach(() => {
  mockFontScale = 1;
});

it("shows the total beside the title and a chevron on a run that opens", async () => {
  const onOpenRun = jest.fn();
  const view = await render(
    <GoalUpcoming
      {...props}
      total={3000}
      items={[item("a", run("Janvier à juin 2027", 3000))]}
      onOpenRun={onOpenRun}
    />,
  );

  expect(view.getByText("À venir")).toBeTruthy();
  expect(view.getAllByText("3’000")).toHaveLength(2);
  fireEvent.press(view.getByText("Janvier à juin 2027"));
  expect(onOpenRun).toHaveBeenCalledTimes(1);
});

it("leaves a run that holds no amount without a press", async () => {
  const onOpenRun = jest.fn();
  const view = await render(
    <GoalUpcoming
      {...props}
      total={null}
      items={[item("b", run("Juillet à octobre", null))]}
      onOpenRun={onOpenRun}
    />,
  );

  fireEvent.press(view.getByText("Juillet à octobre"));
  expect(onOpenRun).not.toHaveBeenCalled();
});

it("never cuts the last month of a range", async () => {
  const view = await render(
    <GoalUpcoming
      {...props}
      total={null}
      items={[item("b", run("Janvier 2027 à février 2028", null))]}
    />,
  );

  expect(
    view.getByText("Janvier 2027 à février 2028").props.numberOfLines,
  ).toBeUndefined();
});

it("puts the state under the month in large text, where side by side cut both", async () => {
  mockFontScale = 2;
  const view = await render(
    <GoalUpcoming
      {...props}
      total={null}
      items={[item("b", run("Janvier à décembre 2027", null))]}
    />,
  );
  const month = view.getByText("Janvier à décembre 2027");

  expect(month.parent).toContainElement(
    view.getByText("goals.detail.nothingPlanned"),
  );
});

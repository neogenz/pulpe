import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsGoalPlanMonth } from "pulpe-shared";

import type { MonthRun, UpcomingItem } from "../goal-presentation";
import { GoalUpcoming } from "./goal-upcoming";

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

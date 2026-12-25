import { act, fireEvent, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";

import { useTipsStore } from "@/core/tips/tips-store";
import { useAmountVisibility } from "@/core/ui/amount-visibility";

import type { CheckableItem, DriftLine } from "../current-month-view-model";
import { HomeTodoCard } from "./home-todo-card";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const recap = { title: "Novembre est terminé", subtitle: "" };
const card = (props: Partial<ComponentProps<typeof HomeTodoCard>>) => (
  <HomeTodoCard
    items={[]}
    uncheckedCount={2}
    uncheckedMovementCount={0}
    drifts={[]}
    currency="CHF"
    isPending={() => false}
    onPoint={jest.fn()}
    onPointItem={jest.fn()}
    onOpenItem={jest.fn()}
    onCatchUp={jest.fn()}
    recap={recap}
    {...props}
  />
);
const hint = { includeHiddenElements: true };

beforeEach(() => useTipsStore.setState({ dismissedIds: [] }));

it("says « commence par là » only once the pointing tip is closed", async () => {
  const view = await render(card({}));
  expect(view.queryByText("home.todo.hint", hint)).toBeNull();

  await act(async () => useTipsStore.setState({ dismissedIds: ["checking"] }));

  expect(view.getByText("home.todo.hint", hint)).toBeTruthy();
});

it("never points at the closed month, only at a row to deal with", async () => {
  const view = await render(card({ uncheckedCount: 0 }));
  expect(view.getByText(recap.title)).toBeTruthy();
  expect(view.queryByText("home.todo.hint", hint)).toBeNull();

  const drifts = [{ line: { name: "Courses" } }] as DriftLine[];
  await view.rerender(card({ uncheckedCount: 0, drifts }));
  expect(view.getByText("home.todo.hint", hint)).toBeTruthy();
});

const groceries: CheckableItem = {
  source: "budgetLine",
  sourceId: "l1",
  id: "line-l1",
  name: "Courses",
  kind: "expense",
  amount: 100,
  consumption: { allocated: 150, available: -50, percentage: 150 },
  envelopeName: null,
  subtitle: { kind: "recurrence", value: "one_off", spreadGroupId: null },
};

it("drops the overrun of a row with the amounts it gives away", async () => {
  const over = "home.toPoint.over";
  const view = await render(card({ items: [groceries] }));
  expect(view.getByText(over)).toBeTruthy();

  await act(async () =>
    useAmountVisibility.setState({ areAmountsHidden: true }),
  );
  await view.rerender(card({ items: [groceries] }));

  expect(view.getByText("Courses")).toBeTruthy();
  expect(view.queryByText(over)).toBeNull();
  useAmountVisibility.setState({ areAmountsHidden: false });
});

it("opens the overruns and what is left to point each on their own page", async () => {
  const onCatchUp = jest.fn();
  const onPoint = jest.fn();
  const drifts = [{ line: { name: "Courses" } }] as DriftLine[];
  const view = await render(card({ drifts, onCatchUp, onPoint }));

  await fireEvent.press(view.getByTestId("home-todo-drift"));
  expect(onCatchUp).toHaveBeenCalledTimes(1);
  expect(onPoint).not.toHaveBeenCalled();

  await fireEvent.press(view.getByTestId("home-todo-to-point"));
  expect(onPoint).toHaveBeenCalledTimes(1);
});

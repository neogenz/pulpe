import { fireEvent, render } from "@testing-library/react-native";
import type { BudgetSparse, Transaction } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { MovementPostponeAction } from "./movement-postpone-action";

const mockPostpone = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};
let mockPeriods: BudgetSparse[];
jest.mock("../transaction-mutations", () => ({
  usePostponeTransaction: () => mockPostpone,
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetPeriods: () => ({ isSuccess: true, data: mockPeriods }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: { month?: string }) =>
      options?.month === undefined ? key : `${key}|${options.month}`,
  }),
}));

const CONFIRM = "budgets.postpone.confirm";
const free = {
  id: "t1",
  kind: "expense",
  budgetLineId: null,
  checkedAt: null,
} as Transaction;
const onPostponed = jest.fn();
const action = (transaction = free) =>
  render(
    <PaperProvider>
      <MovementPostponeAction
        transaction={transaction}
        period={{ month: 12, year: 2026 }}
        currency="CHF"
        onPostponed={onPostponed}
      />
    </PaperProvider>,
  );

beforeEach(() => {
  mockPeriods = [{ id: "january", month: 1, year: 2027 }];
  mockPostpone.mutate.mockReset();
  mockPostpone.isError = false;
  onPostponed.mockClear();
});

it("moves the movement to the next month only once confirmed", async () => {
  mockPostpone.mutate.mockImplementation((_id, { onSuccess }) => onSuccess());
  const view = await action();

  await fireEvent.press(view.getByText(CONFIRM));
  expect(view.getByText("budgets.postpone.title|janvier")).toBeTruthy();
  expect(mockPostpone.mutate).not.toHaveBeenCalled();

  await fireEvent.press(view.getAllByText(CONFIRM)[1]);
  expect(mockPostpone.mutate).toHaveBeenCalledWith("t1", expect.anything());
  expect(onPostponed).toHaveBeenCalledTimes(1);
});

it("says the move failed, and leaves the sheet it came from open", async () => {
  mockPostpone.isError = true;
  const view = await action();
  await fireEvent.press(view.getByText(CONFIRM));

  await fireEvent.press(view.getAllByText(CONFIRM)[1]);

  expect(view.getByText("budgets.actions.line.failure.postpone")).toBeTruthy();
  expect(onPostponed).not.toHaveBeenCalled();
});

it.each([
  [
    "next month has no budget",
    [{ id: "december", month: 12, year: 2026 }],
    free,
  ],
  [
    "the movement is pointed",
    [{ id: "january", month: 1, year: 2027 }],
    { ...free, checkedAt: "2026-12-02T09:00:00Z" },
  ],
])("offers nothing when %s", async (_reason, periods, transaction) => {
  mockPeriods = periods;

  const view = await action(transaction);

  expect(view.queryByText(CONFIRM)).toBeNull();
});

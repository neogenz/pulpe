import type { BudgetLine, Transaction } from "pulpe-shared";
import { fireEvent, render } from "@testing-library/react-native";

import type { ReactNode } from "react";

import { SpreadExistingSheet } from "./spread-existing-sheet";

const mockSpread = jest.fn();
const mockRefetchStaleNetWorth = jest.fn();
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  refetchStaleNetWorth: () => mockRefetchStaleNetWorth(),
}));
jest.mock("@/features/net-worth/use-effect-context", () => ({
  useEffectContext: () =>
    jest.requireActual("../../month-impact").NO_EFFECT_CONTEXT,
}));
jest.mock("../spread-queries", () => ({
  useSpreadExistingLine: () => ({
    mutate: mockSpread,
    isPending: false,
    isError: false,
  }),
}));
jest.mock("@/core/ui/sheet", () => ({
  FormModal: ({ isVisible, children, footer }: Record<string, ReactNode>) =>
    isVisible ? [children, footer] : null,
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));

const props = {
  onDismiss: jest.fn(),
  line: {
    id: "line-1",
    name: "Loyer",
    amount: 120,
    kind: "expense",
  } as BudgetLine,
  anchor: { year: 2026, month: 8 },
  currency: "CHF" as const,
  month: { lines: [], transactions: [], rollover: 0 },
  onSpread: jest.fn(),
};

it("rereads the stale accounts each time the sheet opens, so the impact is not computed from an old net worth", async () => {
  const view = await render(
    <SpreadExistingSheet {...props} isVisible={false} />,
  );
  expect(mockRefetchStaleNetWorth).not.toHaveBeenCalled();
  await view.rerender(<SpreadExistingSheet {...props} isVisible />);
  expect(mockRefetchStaleNetWorth).toHaveBeenCalledTimes(1);
});

it("spreads the forecast over the months kept, then hands over", async () => {
  mockSpread.mockImplementation((_request, { onSuccess }) => onSuccess());
  const view = await render(<SpreadExistingSheet {...props} isVisible />);
  const months = view.getAllByRole("checkbox").length;

  await fireEvent.press(
    view.getByRole("checkbox", { name: /^September 2026/ }),
  );
  await fireEvent.press(view.getByRole("button", { name: /^Spread/ }));

  const [{ budgetLineId, periods }] = mockSpread.mock.calls[0];
  expect(budgetLineId).toBe("line-1");
  expect(periods).toHaveLength(months - 1);
  expect(periods).toContainEqual({ year: 2026, month: 8 });
  expect(periods).not.toContainEqual({ year: 2026, month: 9 });
  expect(props.onSpread).toHaveBeenCalledTimes(1);
});

it("says what the first share leaves this month, and what the next ones take", async () => {
  const insurance = {
    id: "insurance",
    name: "Assurance",
    amount: 300,
    kind: "expense",
  } as BudgetLine;
  const view = await render(
    <SpreadExistingSheet
      {...props}
      isVisible
      line={insurance}
      month={{
        lines: [
          { id: "salary", amount: 1300, kind: "income" } as BudgetLine,
          insurance,
        ],
        transactions: [
          {
            id: "deposit",
            budgetLineId: "insurance",
            amount: 120,
            kind: "expense",
          } as Transaction,
        ],
        rollover: 0,
      }}
    />,
  );

  // 1300 less the 120 spent and the first share of 100.
  expect(view.getByText("1’000")).toBeTruthy();
  expect(view.getByText("1’080")).toBeTruthy();
  expect(view.getByText("The next 2 months take 100 each.")).toBeTruthy();
});

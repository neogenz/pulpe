import type { BudgetLine } from "pulpe-shared";
import { fireEvent, render } from "@testing-library/react-native";

import type { ReactNode } from "react";

import { SpreadExistingSheet } from "./spread-existing-sheet";

const mockSpread = jest.fn();
const mockRefetchStaleNetWorth = jest.fn();
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  refetchStaleNetWorth: () => mockRefetchStaleNetWorth(),
}));
jest.mock("@/features/net-worth/use-effect-context", () => ({
  useEffectContext: () => null,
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
jest.mock("../../month-impact", () => ({
  ...jest.requireActual("../../month-impact"),
  spreadEffect: () => null,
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
  month: { lines: [], transactions: [] } as never,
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

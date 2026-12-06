import type { BudgetLine } from "pulpe-shared";
import { render } from "@testing-library/react-native";

import { SpreadExistingSheet } from "./spread-existing-sheet";

const mockRefetchStaleNetWorth = jest.fn();
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  refetchStaleNetWorth: () => mockRefetchStaleNetWorth(),
}));
jest.mock("@/features/net-worth/use-effect-context", () => ({
  useEffectContext: () => null,
}));
jest.mock("../spread-queries", () => ({
  useSpreadExistingLine: () => ({
    mutate: jest.fn(),
    isPending: false,
    isError: false,
  }),
}));
jest.mock("@/core/ui/sheet", () => ({ FormModal: () => null }));
jest.mock("../../month-impact", () => ({
  ...jest.requireActual("../../month-impact"),
  effectOf: () => null,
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

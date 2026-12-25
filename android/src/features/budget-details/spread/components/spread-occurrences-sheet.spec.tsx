import { render, within } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { SpreadOccurrencesSheet } from "./spread-occurrences-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/ui/sheet", () => ({
  FormModal: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("../spread-queries", () => ({
  useSpreadOccurrences: () => ({
    isPending: false,
    isError: false,
    data: [
      mockOccurrence(1, "2026-01-05T10:00:00+01:00"),
      mockOccurrence(2, null),
    ],
  }),
}));

function mockOccurrence(month: number, checkedAt: string | null) {
  return {
    id: `o-${month}`,
    budgetId: "b",
    month,
    year: 2026,
    name: "Assurance",
    amount: 300,
    kind: "expense",
    checkedAt,
    consumed: 0,
    transactionCount: 0,
  };
}

const open = () =>
  render(
    <PaperProvider>
      <SpreadOccurrencesSheet
        isVisible
        onDismiss={jest.fn()}
        spreadGroupId="g"
        viewedPeriod={{ month: 2, year: 2026 }}
        payDayOfMonth={null}
        currency="CHF"
      />
    </PaperProvider>,
  );

it("lets a checked month say it is checked without swallowing its amount", async () => {
  const view = await open();

  const checked = view.getAllByLabelText("budgets.detail.filters.checked");
  expect(checked).toHaveLength(1);
  // The label sits on the mark alone: the month and the amount stay readable.
  expect(within(checked[0]).queryByText(/300/)).toBeNull();
  expect(view.getAllByText(/300/).length).toBeGreaterThanOrEqual(2);
});

it("lets the amounts go under their label rather than off the sheet at a large text size", async () => {
  const view = await open();

  expect(view.getByText(/^janvier/).parent?.parent).toHaveStyle({
    flexWrap: "wrap",
  });
  expect(view.getByText("budgets.actions.spread.progress").parent).toHaveStyle({
    flexWrap: "wrap",
  });
});

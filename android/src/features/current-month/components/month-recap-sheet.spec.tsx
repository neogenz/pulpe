import { render, within } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { MonthRecapSheet } from "./month-recap-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetDetails: () => ({ data: undefined }),
}));

function renderRecap(carriedOver: number) {
  return render(
    <PaperProvider>
      <MonthRecapSheet
        isVisible
        onDismiss={jest.fn()}
        recap={{
          budgetId: "october",
          month: 10,
          year: 2026,
          openedMonth: 11,
          income: 5000,
          expenses: 4700,
          savings: 500,
          previousRollover: 40,
          endingBalance: 300,
          carriedOver,
          key: "2026-10",
        }}
        currency="CHF"
        budgets={[]}
        onAcknowledge={jest.fn()}
        onShowBudget={jest.fn()}
      />
    </PaperProvider>,
  );
}

it("signs the terms of the sum but not the balance they add up to", async () => {
  const view = await renderRecap(340);

  const summary = within(view.getByTestId("month-recap-summary"));
  expect(summary.getByText("+5’000")).toBeTruthy();
  expect(summary.getByText("340")).toBeTruthy();
});

it("writes a short balance with the minus of the terms above it", async () => {
  const view = await renderRecap(-340);

  const summary = within(view.getByTestId("month-recap-summary"));
  expect(summary.getByText("−340")).toBeTruthy();
});

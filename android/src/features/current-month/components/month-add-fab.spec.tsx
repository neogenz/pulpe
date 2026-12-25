import { fireEvent, render, screen } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { MonthAddFab } from "./month-add-fab";
import type { LoadedMonth } from "./month-page";

const mockSheet = jest.fn();
jest.mock("@/features/transactions/components/transaction-sheet", () => ({
  TransactionSheet: (props: { isVisible: boolean }) => {
    mockSheet(props);
    return null;
  },
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const month = {
  budgetId: "budget-1",
  currency: "CHF",
  period: { startDate: new Date(2026, 10, 1), endDate: new Date(2026, 10, 30) },
} as unknown as LoadedMonth;

describe("MonthAddFab", () => {
  beforeEach(() => mockSheet.mockClear());

  it("opens the add sheet on the month it sits on, then hides under it", async () => {
    await render(
      <PaperProvider>
        <MonthAddFab month={month} isVisible />
      </PaperProvider>,
    );

    await fireEvent.press(screen.getByLabelText("home.addAccessibility"));

    const last = mockSheet.mock.calls.at(-1)?.[0];
    expect(last).toMatchObject({ isVisible: true, budgetId: "budget-1" });
    expect(screen.queryByLabelText("home.addAccessibility")).toBeNull();
  });

  it("steps aside while another sheet is up", async () => {
    await render(
      <PaperProvider>
        <MonthAddFab month={month} isVisible isCovered />
      </PaperProvider>,
    );

    expect(screen.queryByLabelText("home.addAccessibility")).toBeNull();
  });
});

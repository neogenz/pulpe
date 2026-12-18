import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { PointRow } from "./point-row";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));

async function renderRow(isIncome?: boolean, isPointed = false) {
  return render(
    <PaperProvider>
      <PointRow
        title="Remboursement"
        amount="42.00 CHF"
        isIncome={isIncome}
        isPointed={isPointed}
        isSyncing={false}
        onToggle={jest.fn()}
        onOpen={jest.fn()}
      />
    </PaperProvider>,
  );
}

// The circle is the same for both natures: only the `+` tells a refund from the purchase.
it("keeps the + of an income", async () => {
  const view = await renderRow(true);

  expect(view.getByText("+42.00 CHF")).toBeTruthy();
});

it("leaves an outflow unsigned", async () => {
  const view = await renderRow();

  expect(view.getByText("42.00 CHF")).toBeTruthy();
  expect(view.queryByText("+42.00 CHF")).toBeNull();
});

// The tick says « pointé »: the name keeps its ink and is never struck through.
it("keeps a pointed row's name readable, with a tick and no strike", async () => {
  const view = await renderRow(false, true);

  expect(view.getByText("Remboursement")).not.toHaveStyle({
    textDecorationLine: "line-through",
  });
  expect(
    view.getByTestId("hand-tick", { includeHiddenElements: true }),
  ).toBeTruthy();
});

it("prints the pill it is given", async () => {
  const view = await render(
    <PaperProvider>
      <PointRow
        title="Café"
        badge="Imprévu"
        amount="4.50 CHF"
        isPointed={false}
        isSyncing={false}
        onToggle={jest.fn()}
        onOpen={jest.fn()}
      />
    </PaperProvider>,
  );

  expect(view.getByText("Imprévu")).toBeTruthy();
});

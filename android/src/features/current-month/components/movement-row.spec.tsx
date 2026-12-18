import { render } from "@testing-library/react-native";
import type { Transaction } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { MovementRow } from "./movement-row";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));

function renderRow(
  lineName: string | undefined,
  overrides: Partial<Transaction> = {},
) {
  const transaction = {
    name: "Café",
    amount: 4.5,
    kind: "expense",
    checkedAt: "2026-11-03T08:00:00.000Z",
    ...overrides,
  } as Transaction;
  return render(
    <PaperProvider>
      <MovementRow
        transaction={transaction}
        lineName={lineName}
        currency="CHF"
        isSyncing={false}
        onToggle={jest.fn()}
        onOpen={jest.fn()}
      />
    </PaperProvider>,
  );
}

it("names the forecast a movement belongs to and never says it is pointed", async () => {
  const view = await renderRow("Courses");

  expect(view.getByText("Courses")).toBeTruthy();
  expect(view.queryByText(/pointed/i)).toBeNull();
  expect(view.queryByText("budgets.detail.row.unplanned")).toBeNull();
});

it("marks a free expense with the Imprévu pill and no subtitle", async () => {
  const view = await renderRow(undefined);

  expect(view.getByText("budgets.detail.row.unplanned")).toBeTruthy();
  expect(view.queryByText("home.movements.unplanned")).toBeNull();
});

it("lets a saving name itself instead of wearing the pill", async () => {
  const view = await renderRow(undefined, { kind: "saving" });

  expect(view.queryByText("budgets.detail.row.unplanned")).toBeNull();
});

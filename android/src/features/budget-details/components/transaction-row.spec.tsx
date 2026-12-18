import { render } from "@testing-library/react-native";
import type { Transaction } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { TransactionRow } from "./transaction-row";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) =>
      key === "budgets.detail.row.unplanned" ? "Imprévu" : key,
  }),
}));

const NOW = new Date(2026, 10, 7, 12);
function movementOn(date: string): Transaction {
  return {
    id: "coffee",
    budgetId: "budget-1",
    budgetLineId: null,
    name: "Café Lomi",
    amount: 6.5,
    kind: "expense",
    transactionDate: date,
    checkedAt: null,
    createdAt: date,
    updatedAt: date,
  } as Transaction;
}

const today = movementOn("2026-11-07T00:00:00.000Z");

async function renderRow(
  transaction: Transaction,
  options: {
    envelopeName?: string;
    isUnplanned?: boolean;
    isInEnvelope?: boolean;
  } = {},
) {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  const view = await render(
    <PaperProvider>
      <TransactionRow
        transaction={transaction}
        currency="CHF"
        isSyncing={false}
        tagSummary={null}
        envelopeName={options.envelopeName}
        isUnplanned={options.isUnplanned}
        isInEnvelope={options.isInEnvelope}
        onToggle={jest.fn()}
      />
    </PaperProvider>,
  );
  return view;
}

afterEach(() => jest.useRealTimers());

it("names a movement tied to no envelope « Imprévu », with its day", async () => {
  const view = await renderRow(today, { isUnplanned: true });

  expect(view.getByText("Imprévu · aujourd'hui")).toBeOnTheScreen();
});

it("prints its amount without the currency, and reads it with it", async () => {
  const view = await renderRow(today);

  expect(view.getByText("6.50")).toBeOnTheScreen();
  expect(view.getByLabelText("6.50 CHF")).toBeOnTheScreen();
});

it("keeps the plain date for an operation that belongs to an envelope", async () => {
  const view = await renderRow(today, { envelopeName: "Courses" });

  expect(view.queryByText(/Imprévu/)).toBeNull();
  expect(view.getByText("aujourd'hui")).toBeOnTheScreen();
});

it("says nothing of « Imprévu » on a forecast's own page, where every movement belongs to it", async () => {
  const view = await renderRow(today);

  expect(view.queryByText(/Imprévu/)).toBeNull();
  expect(view.getByText("aujourd'hui")).toBeOnTheScreen();
});

it("prints an income's amount in ink with a plus, like the forecasts around it", async () => {
  const view = await renderRow({ ...today, kind: "income", amount: 2040 });

  expect(view.getByText("+2’040")).toBeOnTheScreen();
});

it("opens with the short date and a chevron on the envelope's own page", async () => {
  const view = await renderRow(movementOn("2026-11-03T00:00:00.000Z"), {
    isInEnvelope: true,
  });

  expect(view.getByText("3 nov.")).toBeOnTheScreen();
  expect(view.getByTestId("transaction-chevron")).toBeOnTheScreen();
});

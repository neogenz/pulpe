import { fireEvent, render } from "@testing-library/react-native";
import type { Transaction } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { MovementsPage } from "./movements-page";

const mockPoint = jest.fn(async () => true);
const mockEdit = jest.fn();
const mockMonth = {
  budgetId: "budget-1",
  currency: "CHF",
  period: { year: 2026, month: 11 },
  refresh: jest.fn(),
  details: {
    budget: { id: "budget-1", month: 11, year: 2026 },
    transactions: [] as Transaction[],
    budgetLines: [{ id: "line-1", name: "Courses" }],
  },
};

const translate = (key: string, options?: Record<string, unknown>): string =>
  jest.requireActual("@/core/i18n/i18n").translateForLocale("fr", key, options);

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
jest.mock("../use-movement-editor", () => ({
  useMovementEditor: () => ({ edit: mockEdit, element: null }),
}));
jest.mock("../use-pointing-notice", () => ({
  usePointingNotice: () => ({
    point: mockPoint,
    isPending: () => false,
    element: null,
  }),
}));
jest.mock("./month-add-fab", () => ({
  MONTH_FAB_CLEARANCE: 96,
  MonthAddFab: () => null,
}));
jest.mock("./month-page", () => ({
  MonthPage: ({
    children,
  }: {
    children: (month: typeof mockMonth) => React.ReactNode;
  }) => children(mockMonth),
}));

const movement = (
  name: string,
  overrides: Partial<Transaction> = {},
): Transaction =>
  ({
    id: name,
    name,
    kind: "expense",
    amount: 12,
    budgetLineId: null,
    transactionDate: "2026-11-10T08:00:00.000Z",
    checkedAt: null,
    ...overrides,
  }) as Transaction;

const migros = movement("Migros", { budgetLineId: "line-1" });
const cinema = movement("Cinéma", { checkedAt: "2026-11-11T08:00:00.000Z" });

async function open(...transactions: Transaction[]) {
  mockMonth.details.transactions = transactions;
  return render(
    <PaperProvider>
      <MovementsPage />
    </PaperProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

it("finds a movement by its forecast's name and says when nothing matches", async () => {
  const view = await open(migros, cinema);
  const search = view.getByPlaceholderText(translate("home.movements.search"));

  await fireEvent.changeText(search, "courses");
  expect(view.getByText("Migros")).toBeTruthy();
  expect(view.queryByText("Cinéma")).toBeNull();

  await fireEvent.changeText(search, "zzz");
  expect(view.getByText(translate("home.movements.noMatch"))).toBeTruthy();
});

it("keeps only what is left to point under that filter", async () => {
  const view = await open(migros, cinema);

  await fireEvent.press(
    view.getByText(translate("home.movements.filter.unpointed"), {
      exact: false,
    }),
  );

  expect(view.getByText("Migros")).toBeTruthy();
  expect(view.queryByText("Cinéma")).toBeNull();
});

it("says when the month has no movement", async () => {
  const view = await open();

  expect(view.getByText(translate("home.movements.nothing"))).toBeTruthy();
});

it("points from the circle and takes a pointing back from the same circle", async () => {
  const view = await open(migros, cinema);

  await fireEvent.press(view.getByRole("checkbox", { name: /Migros/ }));
  expect(mockPoint).toHaveBeenLastCalledWith(
    { source: "transaction", sourceId: "Migros", name: "Migros" },
    false,
  );
  await fireEvent.press(view.getByRole("checkbox", { name: /Cinéma/ }));
  expect(mockPoint).toHaveBeenLastCalledWith(
    { source: "transaction", sourceId: "Cinéma", name: "Cinéma" },
    true,
  );
});

it("opens a movement from its row", async () => {
  const view = await open(migros);

  await fireEvent.press(view.getByText("Migros"));

  expect(mockEdit).toHaveBeenCalledWith(migros);
});

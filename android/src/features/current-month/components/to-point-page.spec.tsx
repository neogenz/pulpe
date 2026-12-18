import { render } from "@testing-library/react-native";
import type { Transaction } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { ToPointPage } from "./to-point-page";

const mockMonth = {
  budgetId: "budget-1",
  currency: "CHF",
  period: { year: 2026, month: 11 },
  refresh: jest.fn(),
  viewModel: {
    realized: { realizedBalance: 0 },
    periodProgress: { day: 1 },
    metrics: { remaining: 0 },
  },
  details: {
    budget: { id: "budget-1" },
    transactions: [] as Transaction[],
    budgetLines: [],
    checkingDays: 0,
    separatedAccounts: [] as unknown[],
  },
};

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
jest.mock("../use-movement-editor", () => ({
  useMovementEditor: () => ({ edit: jest.fn(), element: null }),
}));
jest.mock("../use-pointing-notice", () => ({
  usePointingNotice: () => ({
    point: jest.fn(),
    isPending: () => false,
    element: null,
  }),
}));
jest.mock("./reconcile-accounts-sheet", () => ({
  ReconcileAccountsSheet: () => null,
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

const movement = (id: string, checkedAt: string | null) =>
  ({
    id,
    name: id,
    kind: "expense",
    amount: 80,
    budgetLineId: null,
    transactionDate: "2026-11-10T08:00:00.000Z",
    checkedAt,
  }) as Transaction;

const apart = (...transactions: Transaction[]) => [
  {
    accountId: "dupont",
    accountName: "Chantier Dupont",
    transactions,
    budgetLines: [],
  },
];

describe("ToPointPage count (CA30)", () => {
  it("counts the movements of a separated account when only those remain", async () => {
    mockMonth.details.transactions = [];
    mockMonth.details.separatedAccounts = apart(
      movement("Charpente", null),
      movement("Menuisier", null),
    );

    const view = await render(
      <PaperProvider>
        <ToPointPage />
      </PaperProvider>,
    );

    expect(view.getByText("2 à pointer")).toBeTruthy();
    expect(view.queryByText("Tout est pointé.")).toBeNull();
  });
});

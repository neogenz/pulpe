import { act, fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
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
const mockPoint = jest.fn(async () => true);
jest.mock("../use-pointing-notice", () => ({
  usePointingNotice: () => ({
    point: mockPoint,
    isPending: () => false,
    element: null,
  }),
}));
jest.mock("./reconcile-accounts-sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    ReconcileAccountsSheet: ({
      isVisible,
      onRecorded,
      onRecordFailed,
    }: {
      isVisible: boolean;
      onRecorded: () => void;
      onRecordFailed: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text onPress={onRecorded}>record-gap</Text>
          <Text onPress={onRecordFailed}>fail-gap</Text>
        </View>
      ) : null,
  };
});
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

describe("ToPointPage pointing", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMonth.details.separatedAccounts = [];
    mockMonth.details.transactions = [movement("Migros", null)];
    mockMonth.viewModel.realized.realizedBalance = 500;
  });

  const page = () => (
    <PaperProvider>
      <ToPointPage />
    </PaperProvider>
  );

  const circle = (view: Awaited<ReturnType<typeof render>>) =>
    view.getByRole("checkbox", { name: /Migros/ });

  /** The month as the server would answer once the circle was tapped. */
  function answerAsPointed() {
    mockMonth.details.transactions = [
      movement("Migros", "2026-11-12T08:00:00.000Z"),
    ];
    mockMonth.viewModel.realized.realizedBalance = 420;
  }

  it("keeps a row just pointed in place and shows the balance it started from", async () => {
    const view = await render(page());
    await fireEvent.press(circle(view));
    answerAsPointed();
    await view.rerender(page());

    expect(view.getByText("Migros")).toBeTruthy();
    expect(view.getByText("500")).toBeTruthy();
    expect(view.queryByText("Tout est pointé.")).toBeNull();
  });

  it("lets a pointing that was not kept leave the list once the month says so", async () => {
    mockPoint.mockResolvedValueOnce(false);
    const view = await render(page());
    await act(async () => {
      await fireEvent.press(circle(view));
    });
    answerAsPointed();
    await view.rerender(page());

    expect(view.queryByText("Migros")).toBeNull();
    expect(view.getByText("Tout est pointé.")).toBeTruthy();
  });

  it("takes a pointing back from the same circle", async () => {
    const view = await render(page());
    await fireEvent.press(circle(view));
    answerAsPointed();
    await view.rerender(page());
    // Past the circle's double-tap guard.
    const later = Date.now() + 1000;
    const now = jest.spyOn(Date, "now").mockReturnValue(later);
    await fireEvent.press(circle(view));
    now.mockRestore();

    expect(mockPoint).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceId: "Migros" }),
      true,
    );
  });

  it("points a forecast and opens its budget", async () => {
    mockMonth.details.transactions = [];
    const lines = mockMonth.details.budgetLines as unknown[];
    lines.push({
      id: "line-1",
      name: "Loyer",
      kind: "expense",
      recurrence: "fixed",
      amount: 1500,
      checkedAt: null,
    });
    try {
      const view = await render(page());

      await fireEvent.press(view.getByRole("checkbox", { name: /Loyer/ }));
      expect(mockPoint).toHaveBeenCalledWith({
        source: "budgetLine",
        sourceId: "line-1",
        name: "Loyer",
      });
      await fireEvent.press(view.getByText("Loyer"));
      expect(router.push).toHaveBeenCalledWith("/budget/budget-1");
    } finally {
      lines.length = 0;
    }
  });

  it.each([
    ["record-gap", "home.reconcile.recorded"],
    ["fail-gap", "budgets.mutations.activity.error"],
  ])("says how the account comparison ended (%s)", async (action, key) => {
    const view = await render(page());

    await fireEvent.press(view.getByTestId("to-point-compare"));
    await fireEvent.press(view.getByText(action));

    const { translateForLocale } = jest.requireActual("@/core/i18n/i18n");
    expect(view.getByText(translateForLocale("fr", key))).toBeTruthy();
  });
});

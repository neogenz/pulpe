import { act, fireEvent, render } from "@testing-library/react-native";
import type { BudgetSparse } from "pulpe-shared";

import BudgetLineDetailScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/budget/[id]/line/[lineId]";

let mockLineId = "missing-line";
const mockDetails = jest.fn();
const mockToggle = jest.fn();
const mockOverlays = {
  addTransaction: jest.fn(),
  editLine: jest.fn(),
  editTransaction: jest.fn(),
  confirmDelete: jest.fn(),
  showSpread: jest.fn(),
  postpone: jest.fn(),
  catchUp: jest.fn(),
  showOccurrences: jest.fn(),
  showToggleFailure: jest.fn(),
};
const mockSettings = jest.fn();
const mockDetailsRefetch = jest.fn(async () => undefined);
const mockSettingsRefetch = jest.fn(async () => undefined);
const mockUseBudgetPeriods = jest.fn(
  (_year: number | null): { data: BudgetSparse[]; isSuccess: boolean } => ({
    data: [],
    isSuccess: false,
  }),
);

jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useLocalSearchParams: () => ({ id: "budget-1", lineId: mockLineId }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: { amount?: string }) =>
      key === "budgets.detail.row.remaining"
        ? `${key}:${options?.amount}`
        : key,
  }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings(),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetDetails: () => mockDetails(),
  useBudgetPeriods: (year: number | null) => mockUseBudgetPeriods(year),
}));
jest.mock("@/features/tags/tag-queries", () => ({
  useTags: () => ({ data: [] }),
}));
jest.mock("@/features/budgets/toggle-check-mutation", () => ({
  useToggleCheck: () => ({
    mutate: jest.fn(),
    mutateAsync: mockToggle,
    isPending: false,
  }),
  usePendingCheck: () => () => false,
}));
jest.mock("./components/budget-line-detail-overlays", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  return {
    BudgetLineDetailOverlays: forwardRef((_props: object, ref: unknown) => {
      useImperativeHandle(ref, () => mockOverlays);
      return null;
    }),
  };
});

const settings = () => ({
  isPending: false,
  isError: false,
  data: { currency: "CHF", payDayOfMonth: null },
  refetch: mockSettingsRefetch,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockSettings.mockReturnValue(settings());
});

it("shows a retryable query error before the missing-line state", async () => {
  mockDetails.mockReturnValue({
    isPending: false,
    isError: true,
    refetch: mockDetailsRefetch,
  });
  const view = await render(<BudgetLineDetailScreen />);

  expect(view.getByText("budgets.actions.line.loadError")).toBeTruthy();
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockDetailsRefetch).toHaveBeenCalledTimes(1);
  expect(mockSettingsRefetch).toHaveBeenCalledTimes(1);
});

it("shows the missing-line state only after queries succeeded", async () => {
  mockDetails.mockReturnValue({
    isPending: false,
    isError: false,
    data: {
      budget: { year: 2026, month: 12 },
      budgetLines: [],
      transactions: [],
      separatedAccounts: [],
    },
    refetch: mockDetailsRefetch,
  });
  const view = await render(<BudgetLineDetailScreen />);

  expect(view.getByText("budgets.actions.line.missingTitle")).toBeTruthy();
  expect(view.queryByText("budgets.actions.line.loadError")).toBeNull();
  expect(mockUseBudgetPeriods).toHaveBeenCalledWith(2027);
});

describe("an envelope that went past its plan", () => {
  beforeEach(() => {
    mockLineId = "line-1";
    mockDetails.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        budget: { id: "budget-1", year: 2026, month: 11 },
        budgetLines: [
          {
            id: "line-1",
            name: "Courses",
            kind: "expense",
            recurrence: "fixed",
            amount: 600,
            checkedAt: null,
            savingsGoalId: null,
            spreadGroupId: null,
          },
        ],
        transactions: [
          {
            id: "tx-1",
            budgetLineId: "line-1",
            name: "Migros",
            kind: "expense",
            amount: 664.2,
            transactionDate: "2026-11-03T10:00:00.000Z",
            checkedAt: null,
            tagIds: [],
          },
        ],
        separatedAccounts: [],
      },
      refetch: mockDetailsRefetch,
    });
  });

  afterEach(() => {
    mockLineId = "missing-line";
  });

  it("says what was spent against what was planned, without a verdict on the figure", async () => {
    const view = await render(<BudgetLineDetailScreen />);

    // The hero comes first; the movement below carries the same amount.
    expect(view.getAllByLabelText("664.20 CHF")[0]).toBeTruthy();
    expect(
      view.getByText("budgets.actions.line.spentOf", { exact: false }),
    ).toBeTruthy();
    expect(view.getByText("budgets.catchUp.fromForecast")).toBeTruthy();
    expect(view.getByTestId("line-catch-up")).toBeTruthy();
  });

  it("adds a movement from the link beside « Mouvements » and from a plus with no label", async () => {
    const view = await render(<BudgetLineDetailScreen />);

    expect(view.getByText("budgets.actions.line.add")).toBeTruthy();
    expect(view.getByTestId("line-add-activity").props.accessibilityLabel).toBe(
      "budgets.actions.line.note",
    );
    expect(view.queryByText("budgets.actions.line.note")).toBeNull();
  });

  it("edits and deletes the forecast from its own section", async () => {
    const view = await render(<BudgetLineDetailScreen />);

    expect(view.getByText("budgets.actions.line.forecast")).toBeTruthy();
    expect(view.getByText("budgets.mutations.edit")).toBeTruthy();
    expect(view.getByText("budgets.actions.line.deleteForecast")).toBeTruthy();
  });
});

it("says what is left of a forecast begun and not overrun", async () => {
  mockLineId = "line-1";
  const transport = {
    id: "line-1",
    name: "Transport",
    kind: "expense",
    recurrence: "fixed",
    amount: 120,
    checkedAt: null,
  };
  const spend = (amount: number) =>
    mockDetails.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        budget: { id: "budget-1", year: 2026, month: 11 },
        budgetLines: [transport],
        transactions: [
          {
            id: "tx-1",
            budgetLineId: "line-1",
            name: "CFF",
            kind: "expense",
            amount,
            transactionDate: "2026-11-03T10:00:00.000Z",
            checkedAt: null,
            tagIds: [],
          },
        ],
        separatedAccounts: [],
      },
      refetch: mockDetailsRefetch,
    });

  spend(32);
  const view = await render(<BudgetLineDetailScreen />);
  expect(view.getByText("budgets.detail.row.remaining:88")).toBeTruthy();
  spend(120);
  await view.rerender(<BudgetLineDetailScreen />);
  expect(view.queryByText(/budgets\.detail\.row\.remaining/)).toBeNull();
  mockLineId = "missing-line";
});

describe("a one-off expense with no movement yet", () => {
  beforeEach(() => {
    mockLineId = "line-1";
    mockDetails.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        budget: { id: "budget-1", year: 2026, month: 11 },
        budgetLines: [
          {
            id: "line-1",
            name: "Pneus d'hiver",
            kind: "expense",
            recurrence: "one_off",
            amount: 480,
            checkedAt: null,
            savingsGoalId: null,
            spreadGroupId: null,
          },
        ],
        transactions: [],
        separatedAccounts: [],
      },
      refetch: mockDetailsRefetch,
    });
  });

  afterEach(() => {
    mockLineId = "missing-line";
  });

  it("shows « Lisser » and « Reporter » on the page, and no empty card of movements", async () => {
    const view = await render(<BudgetLineDetailScreen />);

    expect(
      view.getByText("budgets.mutations.forecast.spreadTitle"),
    ).toBeTruthy();
    expect(view.getByText("budgets.actions.line.postpone")).toBeTruthy();
    expect(view.queryByText("budgets.actions.line.movements")).toBeNull();
    expect(
      view.getByText("budgets.actions.line.untouched.expense", {
        exact: false,
      }),
    ).toBeTruthy();
    // What was planned stands as the figure, not a 0.
    expect(view.getByLabelText("480 CHF")).toBeTruthy();
  });
});

describe("what the actions of a forecast lead to", () => {
  const line = {
    id: "line-1",
    name: "Pneus",
    kind: "expense",
    recurrence: "one_off",
    amount: 100,
    checkedAt: null,
    savingsGoalId: null,
    spreadGroupId: null,
  };
  const spent = {
    id: "tx-1",
    budgetLineId: "line-1",
    name: "Garage",
    kind: "expense",
    amount: 130,
    transactionDate: "2026-11-03T10:00:00.000Z",
    checkedAt: null,
    tagIds: [],
  };

  function show(data: object) {
    mockDetails.mockReturnValue({
      isPending: false,
      isError: false,
      data: {
        budget: { id: "budget-1", year: 2026, month: 11 },
        budgetLines: [line],
        transactions: [],
        separatedAccounts: [],
        ...data,
      },
      refetch: mockDetailsRefetch,
    });
    return render(<BudgetLineDetailScreen />);
  }

  beforeEach(() => {
    mockLineId = "line-1";
  });
  afterEach(() => {
    mockLineId = "missing-line";
  });

  it.each([
    ["budgets.mutations.edit", "editLine"],
    ["budgets.mutations.forecast.spreadTitle", "showSpread"],
    ["budgets.actions.line.postpone", "postpone"],
    ["budgets.actions.line.deleteForecast", "confirmDelete"],
  ] as const)("opens the matching form from %s", async (label, action) => {
    const view = await show({});

    await fireEvent.press(view.getByText(label));

    expect(mockOverlays[action]).toHaveBeenCalledTimes(1);
  });

  it("opens the matching form from each way to a movement", async () => {
    const view = await show({
      budgetLines: [{ ...line, spreadGroupId: "spread-1" }],
      transactions: [spent],
    });

    await fireEvent.press(view.getByTestId("line-add-activity"));
    expect(mockOverlays.addTransaction).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByText("budgets.actions.line.add"));
    expect(mockOverlays.addTransaction).toHaveBeenCalledTimes(2);
    await fireEvent.press(view.getByTestId("line-catch-up"));
    expect(mockOverlays.catchUp).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByText("Garage"));
    expect(mockOverlays.editTransaction).toHaveBeenCalledWith(spent);
    await fireEvent.press(view.getByText("budgets.actions.line.viewSpread"));
    expect(mockOverlays.showOccurrences).toHaveBeenCalledTimes(1);
  });

  it("says a pointing failed", async () => {
    mockToggle.mockRejectedValueOnce(new Error("offline"));
    const view = await show({ transactions: [spent] });

    await act(async () => {
      await fireEvent.press(view.getByRole("checkbox", { name: /Garage/ }));
    });

    expect(mockToggle).toHaveBeenCalledWith({
      source: "transaction",
      sourceId: "tx-1",
    });
    expect(mockOverlays.showToggleFailure).toHaveBeenCalledTimes(1);
  });

  it("keeps « Reporter » out of reach while next month has no budget", async () => {
    mockUseBudgetPeriods.mockReturnValueOnce({ data: [], isSuccess: true });
    const view = await show({});

    await fireEvent.press(view.getByText("budgets.actions.line.postpone"));

    expect(mockOverlays.postpone).not.toHaveBeenCalled();
    expect(
      view.getByText(/budgets\.actions\.line\.createTargetBudget/),
    ).toBeTruthy();
  });

  it("opens « Reporter » when next month has its budget", async () => {
    mockUseBudgetPeriods.mockReturnValueOnce({
      data: [{ id: "december", month: 12, year: 2026 }],
      isSuccess: true,
    });
    const view = await show({});

    await fireEvent.press(view.getByText("budgets.actions.line.postpone"));

    expect(mockOverlays.postpone).toHaveBeenCalledTimes(1);
  });

  it("charges the overrun of a separated account to it, with no catch-up", async () => {
    const view = await show({
      budgetLines: [],
      separatedAccounts: [
        {
          accountId: "account-1",
          accountName: "Compte test",
          budgetLines: [line],
          transactions: [spent],
        },
      ],
    });

    expect(
      view.getByText("budgets.actions.line.overrunSeparated"),
    ).toBeTruthy();
    expect(view.queryByTestId("line-catch-up")).toBeNull();
  });
});

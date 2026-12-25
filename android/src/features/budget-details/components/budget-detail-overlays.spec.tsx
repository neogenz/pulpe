import { buildCurrentMonthViewModel } from "@/features/current-month/current-month-view-model";
import type { Transaction } from "pulpe-shared";
import { createRef } from "react";
import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { MD3LightTheme, PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  announceRemovedLine,
  clearRemovedLine,
  useRemovedLineNotice,
} from "../removed-line-notice";
import {
  BudgetDetailOverlays,
  type BudgetDetailOverlaysHandle,
} from "./budget-detail-overlays";

const mockCurrentMonth = { budgetId: "budget-10" as string | null };
jest.mock("@/features/current-month/current-month-queries", () => ({
  useCurrentMonth: () => mockCurrentMonth,
}));
jest.mock("./catch-up-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    CatchUpSheet: ({ onDone }: { onDone: () => void }) => (
      <Text onPress={onDone}>finish-catch-up</Text>
    ),
  };
});
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
const mockRemoval = {
  last: null as Transaction | null,
  undoable: [] as Transaction[],
  failure: null as "delete" | "undo" | null,
  isPending: false,
  forget: jest.fn(),
  undo: jest.fn(),
  remove: jest.fn(),
  dismissFailure: jest.fn(),
};
jest.mock("@/features/transactions/use-transaction-removal", () => ({
  useTransactionRemoval: () => mockRemoval,
}));
jest.mock("@/features/transactions/components/transaction-sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    TransactionSheet: ({
      isVisible,
      transaction,
      onSaved,
      onDelete,
    }: {
      isVisible: boolean;
      transaction?: Transaction;
      onSaved: () => void;
      onDelete?: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text>{transaction ? "edit-activity" : "add-activity"}</Text>
          <Text onPress={onSaved}>save-activity</Text>
          {onDelete && <Text onPress={onDelete}>delete-activity</Text>}
        </View>
      ) : null,
  };
});
// Paper's menu waits for a native measure no spec can give it.
jest.mock("@/core/ui/menu", () => {
  const { Text } = jest.requireActual("react-native");
  function Menu({
    visible,
    children,
  }: {
    visible: boolean;
    children: React.ReactNode;
  }) {
    return visible ? children : null;
  }
  function Item({ title, onPress }: { title: string; onPress: () => void }) {
    return <Text onPress={onPress}>{title}</Text>;
  }
  Menu.Item = Item;
  return { Menu };
});
jest.mock("./budget-line-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    BudgetLineSheet: ({
      isVisible,
      initialKind,
      onSaved,
    }: {
      isVisible: boolean;
      initialKind?: string;
      onSaved: (isEveryMonth: boolean) => void;
    }) =>
      isVisible ? (
        <>
          <Text
            onPress={() => onSaved(false)}
          >{`add-line:${initialKind}`}</Text>
          <Text onPress={() => onSaved(true)}>add-every-month</Text>
        </>
      ) : null,
  };
});
jest.mock("../savings-withdrawal/components/savings-withdrawal-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    SavingsWithdrawalSheet: ({
      isVisible,
      onWithdrawn,
    }: {
      isVisible: boolean;
      onWithdrawn: () => void;
    }) => (isVisible ? <Text onPress={onWithdrawn}>withdraw</Text> : null),
  };
});
jest.mock("@/features/current-month/components/realized-balance-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    RealizedBalanceSheet: ({
      isVisible,
      onReconcile,
    }: {
      isVisible: boolean;
      onReconcile?: () => void;
    }) =>
      isVisible ? (
        <Text onPress={onReconcile}>
          {onReconcile ? "reconcile" : "no-reconcile"}
        </Text>
      ) : null,
  };
});
jest.mock(
  "@/features/current-month/components/reconcile-accounts-sheet",
  () => {
    const { Text, View } = jest.requireActual("react-native");
    return {
      ReconcileAccountsSheet: ({
        isVisible,
        budgetId,
        month,
        onRecorded,
        onRecordFailed,
      }: {
        isVisible: boolean;
        budgetId: string;
        month: { available: number } | null;
        onRecorded: () => void;
        onRecordFailed: () => void;
      }) =>
        isVisible ? (
          <View>
            <Text>{`${budgetId}:${month?.available}`}</Text>
            <Text onPress={onRecorded}>record-gap</Text>
            <Text onPress={onRecordFailed}>fail-gap</Text>
          </View>
        ) : null,
    };
  },
);

async function renderOverlays(month = 10) {
  const ref = createRef<BudgetDetailOverlaysHandle>();
  const view = await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <PaperProvider>
        <BudgetDetailOverlays
          ref={ref}
          budgetId={`budget-${month}`}
          period={{ year: 2026, month }}
          currency="CHF"
          payDayOfMonth={null}
          missingAmount={0}
          monthName="octobre"
          ledger={{ lines: [], transactions: [], rollover: -120 }}
          separatedAccounts={[]}
          viewModel={buildCurrentMonthViewModel(
            {
              budget: {
                id: `budget-${month}`,
                year: 2026,
                month,
                rollover: -120,
                description: "",
                templateId: "t",
                createdAt: "2026-01-01",
                updatedAt: "2026-01-01",
              },
              history: null,
              budgetLines: [],
              transactions: [],
              separatedAccounts: [],
            },
            { now: new Date(2026, 9, 27) },
          )}
        />
      </PaperProvider>
    </SafeAreaProvider>,
  );
  return { ref, view };
}

/**
 * A budget is made of forecasts, and a loose operation is the other way to add
 * to it: two actions behind one FAB, the Android speed dial, rather than two
 * buttons written into the page.
 */
it("adds a forecast or a loose operation from its FAB menu", async () => {
  const { view } = await renderOverlays();

  await fireEvent.press(view.getByLabelText("budgets.mutations.add"));
  await fireEvent.press(
    view.getByTestId("budget-add-forecast", { includeHiddenElements: true }),
  );
  expect(view.getByText("add-line:undefined")).toBeTruthy();
});

it("offers the loose operation as the menu's second action", async () => {
  const { view } = await renderOverlays();

  await fireEvent.press(view.getByLabelText("budgets.mutations.add"));
  await fireEvent.press(
    view.getByTestId("budget-add-activity", { includeHiddenElements: true }),
  );
  await waitFor(() => expect(view.getByText("add-activity")).toBeTruthy());
});

it("paints its round « + » in the colours of every other one, open or closed", async () => {
  const { view } = await renderOverlays();
  const { primary, onPrimary } = MD3LightTheme.colors;
  const expectColours = () => {
    expect(view.getByTestId("budget-add-container")).toHaveStyle({
      backgroundColor: primary,
    });
    const icon = within(view.getByTestId("budget-add-content")).getByTestId(
      "cross-fade-icon-current",
    );
    expect(icon.children[0]).toHaveStyle({ color: onPrimary });
  };

  expectColours();
  await fireEvent.press(view.getByTestId("budget-add"));
  expectColours();
});

it("folds the open speed dial on Back instead of leaving the budget", async () => {
  const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  const addListener = jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, listener) => {
      handlers.push(listener);
      return { remove: () => handlers.splice(handlers.indexOf(listener), 1) };
    });
  try {
    const { view } = await renderOverlays();
    expect(handlers).toHaveLength(0);

    await fireEvent.press(view.getByLabelText("budgets.mutations.add"));
    expect(handlers).toHaveLength(1);

    let isHandled: boolean | null | undefined;
    await act(async () => {
      isHandled = handlers[0]!({} as never);
    });

    expect(isHandled).toBe(true);
    // Closed: the handler is gone, so the next Back leaves the screen.
    expect(handlers).toHaveLength(0);
  } finally {
    addListener.mockRestore();
  }
});

it.each([1, 10, 12])(
  "reconciles the viewed month %s with its own available",
  async (month) => {
    mockCurrentMonth.budgetId = `budget-${month}`;
    const { ref, view } = await renderOverlays(month);
    await act(() => ref.current?.showRealizedBalance());
    await fireEvent.press(view.getByText("reconcile"));
    expect(view.getByText(`budget-${month}:-120`)).toBeTruthy();
    expect(view.queryByText("reconcile")).toBeNull();
  },
);

it("offers no comparison on a month other than the current one", async () => {
  mockCurrentMonth.budgetId = "budget-11";
  const { ref, view } = await renderOverlays(10);
  await act(() => ref.current?.showRealizedBalance());
  expect(view.getByText("no-reconcile")).toBeTruthy();
});

it("stops holding the gap against a month that is no longer the current one", async () => {
  mockCurrentMonth.budgetId = "budget-10";
  const { ref, view } = await renderOverlays(10);
  await act(() => ref.current?.showRealizedBalance());
  await fireEvent.press(view.getByText("reconcile"));
  expect(view.getByText("budget-10:-120")).toBeTruthy();

  mockCurrentMonth.budgetId = "budget-11";
  // Any state change re-renders the overlays on the new period.
  await act(() => ref.current?.showRealizedBalance());
  expect(view.getByText("budget-10:undefined")).toBeTruthy();
});

it("opens the forecast sheet on the nature of the section that asked, and on none from the FAB", async () => {
  const { ref, view } = await renderOverlays();

  await act(() => ref.current?.showForecast("saving"));
  expect(view.getByText("add-line:saving")).toBeTruthy();
});

it("compares the viewed month with the bank straight from the month's menu", async () => {
  mockCurrentMonth.budgetId = "budget-10";
  const { ref, view } = await renderOverlays(10);

  await act(() => ref.current?.showReconcile());

  expect(view.getByText("budget-10:-120")).toBeTruthy();
});

it("confirms a forecast removed on its own page, then forgets it", async () => {
  const { view } = await renderOverlays();
  await act(() =>
    announceRemovedLine({ caption: "budgets.actions.line.removedCaption" }),
  );

  expect(view.getByText("budgets.actions.line.removed")).toBeTruthy();
  expect(view.getByText("budgets.actions.line.removedCaption")).toBeTruthy();

  await act(() => clearRemovedLine());
  expect(useRemovedLineNotice.getState().notice).toBeNull();
});

describe("what happens to a movement", () => {
  const movement = { id: "tx-1", name: "Courses" } as Transaction;
  const anchor = { x: 10, y: 10 };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRemoval.last = null;
    mockRemoval.undoable = [];
    mockRemoval.failure = null;
  });

  it("deletes it from its context menu", async () => {
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.showTransactionMenu(movement, anchor));

    await fireEvent.press(view.getByText("budgets.mutations.delete"));

    expect(mockRemoval.remove).toHaveBeenCalledWith(movement);
  });

  it("edits it from its context menu and confirms the change", async () => {
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.showTransactionMenu(movement, anchor));
    await fireEvent.press(view.getByText("budgets.mutations.edit"));
    expect(view.getByText("edit-activity")).toBeTruthy();

    await fireEvent.press(view.getByText("save-activity"));

    expect(view.queryByText("edit-activity")).toBeNull();
    expect(
      view.getByText("budgets.mutations.outcome.activityUpdated"),
    ).toBeTruthy();
  });

  it("deletes it from its own sheet", async () => {
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.editTransaction(movement));

    await fireEvent.press(view.getByText("delete-activity"));

    expect(mockRemoval.remove).toHaveBeenCalledWith(
      movement,
      expect.any(Function),
    );
  });

  it.each([
    [[movement], "budgets.mutations.removal.removedOne"],
    [[movement, movement], "budgets.mutations.removal.removedMany"],
  ])("offers to undo what was just deleted (%#)", async (undoable, message) => {
    mockRemoval.last = movement;
    mockRemoval.undoable = undoable;
    const { view } = await renderOverlays();

    expect(view.getByText(message)).toBeTruthy();
    await fireEvent.press(view.getByText("budgets.mutations.undo"));

    expect(mockRemoval.undo).toHaveBeenCalledTimes(1);
  });

  it("says a deletion failed rather than offering to undo it", async () => {
    mockRemoval.last = movement;
    mockRemoval.undoable = [movement];
    mockRemoval.failure = "delete";

    const { view } = await renderOverlays();

    expect(
      view.getByText("budgets.mutations.removal.deleteError"),
    ).toBeTruthy();
    expect(view.queryByText("budgets.mutations.undo")).toBeNull();
  });

  it("says a pointing was not saved", async () => {
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.showToggleFailure());

    expect(view.getByText("budgets.mutations.toggleError")).toBeTruthy();
    await fireEvent.press(view.getByText("common.close"));
  });

  it("takes a pointing back from its notice", async () => {
    const undo = jest.fn();
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.showPointed({ name: "Loyer", undo }));

    await fireEvent.press(view.getByText("common.cancel"));

    expect(undo).toHaveBeenCalledTimes(1);
  });
});

describe("the confirmation after a change", () => {
  it.each([
    ["showForecast", "add-line:undefined", "forecastAdded"],
    ["showForecast", "add-every-month", "forecastAddedEveryMonth"],
    ["showCatchUp", "finish-catch-up", "forecastUpdated"],
    ["showWithdrawal", "withdraw", "withdrawalReady"],
  ] as const)("is worded for %s, %s", async (open, save, outcome) => {
    const { ref, view } = await renderOverlays();
    await act(() => ref.current?.[open]());

    await fireEvent.press(view.getByText(save));

    expect(view.getByText(`budgets.mutations.outcome.${outcome}`)).toBeTruthy();
  });

  it("says a movement was added", async () => {
    const { view } = await renderOverlays();
    await fireEvent.press(view.getByLabelText("budgets.mutations.add"));
    await fireEvent.press(
      view.getByTestId("budget-add-activity", { includeHiddenElements: true }),
    );

    await fireEvent.press(view.getByText("save-activity"));

    expect(
      view.getByText("budgets.mutations.outcome.activityAdded"),
    ).toBeTruthy();
  });

  it.each([
    ["record-gap", "home.reconcile.recorded"],
    ["fail-gap", "budgets.mutations.activity.error"],
  ])("says how the account comparison ended (%s)", async (action, message) => {
    mockCurrentMonth.budgetId = "budget-10";
    const { ref, view } = await renderOverlays(10);
    await act(() => ref.current?.showReconcile());

    await fireEvent.press(view.getByText(action));

    expect(view.getByText(message)).toBeTruthy();
  });
});

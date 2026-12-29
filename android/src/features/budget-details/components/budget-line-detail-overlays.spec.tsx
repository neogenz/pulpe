import type { BudgetLine, Transaction } from "pulpe-shared";
import { createRef } from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { clearRemovedLine, useRemovedLineNotice } from "../removed-line-notice";
import {
  BudgetLineDetailOverlays,
  type BudgetLineDetailOverlaysHandle,
} from "./budget-line-detail-overlays";

const mockRefetchStaleNetWorth = jest.fn();
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  refetchStaleNetWorth: () => mockRefetchStaleNetWorth(),
}));
const mockDeleteLine = jest.fn();
const mockDeletePair = jest.fn();
const mockPostpone = jest.fn();
const mockUndo = jest.fn();
const mockRemoveTransaction = jest.fn();
const mockMutationState = {
  isPending: false,
  isError: false,
  reset: jest.fn(),
};
const mockRemoval = {
  last: null as Transaction | null,
  undoable: [] as Transaction[],
  failure: null as "delete" | "undo" | null,
  forget: jest.fn(),
  undo: mockUndo,
  remove: mockRemoveTransaction,
  dismissFailure: jest.fn(),
};

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: object) =>
      /nextMonth|pairDescription/.test(key)
        ? `${key} ${JSON.stringify(options)}`
        : key,
  }),
}));
jest.mock("@/features/net-worth/use-effect-context", () => ({
  useEffectContext: () => ({
    accounts: [],
    rates: {},
    baseCurrency: "CHF",
    separatedIds: new Set(),
    accountNames: new Map(),
  }),
}));
let mockBudgets: unknown[] | undefined;
const mockRefetchStaleBudgets = jest.fn();
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => ({ data: mockBudgets }),
  refetchStaleBudgetList: () => mockRefetchStaleBudgets(),
}));
jest.mock("../budget-line-mutations", () => ({
  useDeleteBudgetLine: () => ({ mutate: mockDeleteLine, ...mockMutationState }),
  usePostponeBudgetLine: () => ({ mutate: mockPostpone, ...mockMutationState }),
}));
jest.mock("../savings-withdrawal/withdrawal-mutations", () => ({
  useDeleteSavingsWithdrawal: () => ({
    mutate: mockDeletePair,
    isPending: false,
  }),
}));
jest.mock("@/features/transactions/use-transaction-removal", () => ({
  useTransactionRemoval: () => mockRemoval,
}));
jest.mock("@/features/transactions/components/transaction-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    TransactionSheet: ({
      isVisible,
      transaction,
      onDelete,
    }: {
      isVisible: boolean;
      transaction?: Transaction;
      onDelete?: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text>{transaction ? "edit-activity" : "add-activity"}</Text>
          {onDelete && (
            <Pressable onPress={onDelete}>
              <Text>delete-activity</Text>
            </Pressable>
          )}
        </View>
      ) : null,
  };
});
jest.mock("./budget-line-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    BudgetLineSheet: ({ isVisible }: { isVisible: boolean }) =>
      isVisible ? <Text>edit-line</Text> : null,
  };
});
jest.mock("../spread/components/spread-existing-sheet", () => ({
  SpreadExistingSheet: () => null,
}));
jest.mock("../spread/components/spread-occurrences-sheet", () => ({
  SpreadOccurrencesSheet: () => null,
}));

const transaction = { id: "transaction-1", name: "Courses" } as Transaction;
const line = {
  id: "line-1",
  name: "Courses",
  amount: 200,
  kind: "expense",
  recurrence: "one_off",
  updatedAt: "2026-08-01T00:00:00Z",
  spreadGroupId: null,
  savingsWithdrawalGroupId: null,
} as BudgetLine;

async function renderOverlays(overrides: Partial<BudgetLine> = {}) {
  const ref = createRef<BudgetLineDetailOverlaysHandle>();
  const onLeave = jest.fn();
  const view = await render(
    <PaperProvider>
      <BudgetLineDetailOverlays
        ref={ref}
        budgetId="budget-1"
        period={{ year: 2026, month: 8 }}
        currency="CHF"
        payDayOfMonth={null}
        line={{ ...line, ...overrides }}
        transactions={[transaction]}
        ledger={{
          lines: [{ ...line, ...overrides }],
          transactions: [],
          rollover: 0,
          separatedIds: new Set(["dupont"]),
        }}
        onLeave={onLeave}
      />
    </PaperProvider>,
  );
  return { ref, onLeave, view };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockBudgets = undefined;
  mockRemoval.last = null;
  mockRemoval.undoable = [];
  mockRemoval.failure = null;
  mockMutationState.isError = false;
});

it("owns add, edit, activity removal and undo transitions", async () => {
  mockRemoval.last = transaction;
  mockRemoval.undoable = [transaction];
  const { ref, view } = await renderOverlays();

  await act(() => ref.current?.editLine());
  await act(() => ref.current?.addTransaction());
  await act(() => ref.current?.editTransaction(transaction));

  expect(view.getByText("edit-line")).toBeTruthy();
  expect(view.getByText("add-activity")).toBeTruthy();
  expect(view.getByText("edit-activity")).toBeTruthy();
  await fireEvent.press(view.getByText("delete-activity"));
  await fireEvent.press(view.getByText("budgets.mutations.undo"));
  expect(mockRemoveTransaction).toHaveBeenCalledWith(
    transaction,
    expect.any(Function),
  );
  expect(mockUndo).toHaveBeenCalledTimes(1);
});

it("rereads a net worth a pointing left stale when the delete announcement opens", async () => {
  const { ref } = await renderOverlays();
  mockRefetchStaleNetWorth.mockClear();

  await act(() => ref.current?.confirmDelete());
  expect(mockRefetchStaleNetWorth).toHaveBeenCalledTimes(1);
});

it("says what a deletion does to the disponible before it happens", async () => {
  const { ref, view, onLeave } = await renderOverlays();
  await act(() => ref.current?.confirmDelete());

  expect(mockDeleteLine).not.toHaveBeenCalled();
  expect(view.getByText("budgets.impact.ok")).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.actions.line.deleteConfirm"));

  expect(mockDeleteLine).toHaveBeenCalledWith("line-1", expect.any(Object));
  const callbacks = mockDeleteLine.mock.calls[0][1] as {
    onSuccess: () => void;
  };
  await act(() => callbacks.onSuccess());
  expect(onLeave).toHaveBeenCalledTimes(1);
  // The page closes, so the month underneath is left the words to confirm it.
  expect(useRemovedLineNotice.getState().notice?.caption).toMatch(
    /^budgets\.actions\.line\.removedCaption(Neutral)?/,
  );
  clearRemovedLine();
});

it("surfaces a failed simple deletion in the sheet", async () => {
  mockMutationState.isError = true;
  const { ref, view } = await renderOverlays();
  await act(() => ref.current?.confirmDelete());

  expect(
    view.getByText("budgets.actions.line.failure.deleteLine"),
  ).toBeTruthy();
});

it("asks before postponing, then leaves the detail", async () => {
  const { ref, view, onLeave } = await renderOverlays();
  await act(() => ref.current?.postpone());

  expect(mockPostpone).not.toHaveBeenCalled();
  expect(view.getByText("budgets.postpone.title")).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.postpone.confirm"));

  expect(mockPostpone).toHaveBeenCalledWith("line-1", expect.any(Object));
  await act(() =>
    (mockPostpone.mock.calls[0][1] as { onSuccess: () => void }).onSuccess(),
  );
  expect(onLeave).toHaveBeenCalledTimes(1);
});

it("says next month keeps its figure when the budget's own money moves to it", async () => {
  mockBudgets = [
    { id: "b", year: 2026, month: 10, remaining: 12 },
    { id: "a", year: 2026, month: 9, remaining: 2345.7 },
  ];
  const { ref, view } = await renderOverlays({ amount: 80 });
  await act(() => ref.current?.postpone());

  expect(mockRefetchStaleBudgets).toHaveBeenCalledTimes(1);
  expect(
    view.getByText(
      'budgets.postpone.nextMonth {"month":"Septembre","remaining":"2’345.70","amount":"80"}',
    ),
  ).toBeTruthy();
});

it.each([
  ["a separated account's forecast", 2345.7, { accountId: "dupont" }],
  ["a next month whose figure is not known", undefined, {}],
])("promises nothing of next month for %s", async (_, remaining, overrides) => {
  mockBudgets = [{ id: "a", year: 2026, month: 9, remaining }];
  const { ref, view } = await renderOverlays(overrides);
  await act(() => ref.current?.postpone());

  expect(view.getByText("budgets.postpone.title")).toBeTruthy();
  expect(view.queryByText(/budgets\.postpone\.nextMonth/)).toBeNull();
});

it("surfaces a failed postpone in the sheet", async () => {
  mockMutationState.isError = true;
  const { ref, view } = await renderOverlays();
  await act(() => ref.current?.postpone());

  expect(view.getByText("budgets.actions.line.failure.postpone")).toBeTruthy();
});

it("keeps both scopes of a linked savings deletion explicit", async () => {
  const { ref, view } = await renderOverlays({
    savingsWithdrawalGroupId: "withdrawal-1",
  });
  await act(() => ref.current?.confirmDelete());
  expect(
    view.getByText(/"incomeMonth":"juillet","repaymentMonth":"août"/),
  ).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.actions.line.keepIncome"));
  expect(mockDeletePair.mock.calls[0][0]).toEqual({
    groupId: "withdrawal-1",
    scope: "repayment",
  });

  const callbacks = mockDeletePair.mock.calls[0][1] as { onError: () => void };
  await act(() => callbacks.onError());
  expect(
    view.getByText("budgets.actions.line.failure.deletePair"),
  ).toBeTruthy();

  await act(() => ref.current?.confirmDelete());
  await fireEvent.press(view.getByText("budgets.actions.line.cancelPair"));
  expect(mockDeletePair.mock.calls[1][0]).toEqual({
    groupId: "withdrawal-1",
    scope: "pair",
  });
});

it.each([
  ["delete", "budgets.mutations.removal.deleteError"],
  ["undo", "budgets.mutations.removal.undoError"],
] as const)(
  "says a movement's %s failed instead of offering to undo",
  async (failure, message) => {
    mockRemoval.failure = failure;
    mockRemoval.last = transaction;
    mockRemoval.undoable = [transaction];

    const { view } = await renderOverlays();

    expect(view.getByText(message)).toBeTruthy();
    expect(view.queryByText("budgets.mutations.undo")).toBeNull();
  },
);

it("says a pointing was not saved", async () => {
  const { ref, view } = await renderOverlays();

  await act(() => ref.current?.showToggleFailure());

  expect(view.getByText("budgets.mutations.toggleError")).toBeTruthy();
});

it.each([
  ["confirmDelete", "budgets.actions.line.deleteConfirm", mockDeleteLine],
  ["postpone", "budgets.postpone.confirm", mockPostpone],
] as const)(
  "changes nothing when %s is called off",
  async (open, confirm, mutation) => {
    const { ref, view, onLeave } = await renderOverlays();
    await act(() => ref.current?.[open]());

    await fireEvent.press(view.getByText("common.cancel"));

    expect(view.queryByText(confirm)).toBeNull();
    expect(mutation).not.toHaveBeenCalled();
    expect(onLeave).not.toHaveBeenCalled();
    expect(mockMutationState.reset).toHaveBeenCalled();
  },
);

it("warns that deleting keeps the movements and leaves the template alone", async () => {
  const { ref, view } = await renderOverlays({ templateLineId: "template-1" });

  await act(() => ref.current?.confirmDelete());

  expect(
    view.getByText("budgets.actions.line.deleteMovements", { exact: false }),
  ).toBeTruthy();
  expect(view.getByText("budgets.actions.line.deleteTemplate")).toBeTruthy();
});

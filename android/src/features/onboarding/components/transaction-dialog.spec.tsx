import { act, fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { useOnboardingStore } from "../onboarding-store";
import { createCustomTransaction } from "../onboarding-transaction";
import { TransactionDialog } from "./transaction-dialog";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
// A host element carrying the props, so the spec can see where the field sits
// and how it is set without loading the real input.
let mockTypeAmount: (amount: number | null) => void = () => undefined;
jest.mock("@/core/ui/amount-field", () => {
  const { View } = jest.requireActual("react-native");
  return {
    AmountField: (props: {
      autoFocus?: boolean;
      onChange: (amount: number | null) => void;
    }) => {
      mockTypeAmount = props.onChange;
      return <View testID="amount-field" autoFocus={props.autoFocus} />;
    },
  };
});
// The store reaches the notification scheduler through the session store,
// which needs a native module no test can load.
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/observability/analytics-client", () =>
  jest.requireMock("@/core/observability/analytics"),
);
// Mints ids through the native crypto binding, which no test can load.
jest.mock("../onboarding-transaction", () => ({
  createCustomTransaction: jest.fn(),
}));

/**
 * Paper's centred Dialog had no keyboard handling, and the edge-to-edge window
 * keeps its full height under the IME: "Ajouter" sat under the keys. The form
 * now opens in the shared FormModal, which pins its action above the keyboard.
 */
it("opens in the shared form modal with its action pinned in the footer", async () => {
  const onDismiss = jest.fn();
  const view = await render(
    <PaperProvider>
      <TransactionDialog
        kind="expense"
        currency="CHF"
        editing={null}
        onDismiss={onDismiss}
      />
    </PaperProvider>,
  );

  expect(view.getByTestId("form-modal").props.visible).toBe(true);
  expect(view.getByText("onboarding.transaction.title.expense")).toBeTruthy();
  expect(
    view.getByRole("button", { name: "onboarding.transaction.add" }),
  ).toBeDisabled();

  await fireEvent.press(view.getByLabelText("common.close"));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

/**
 * Like every form that takes an amount, the dialog leads with it and opens the
 * keyboard on it; the name follows.
 */
it("leads with the amount, focused, before the name", async () => {
  const view = await render(
    <PaperProvider>
      <TransactionDialog
        kind="expense"
        currency="CHF"
        editing={null}
        onDismiss={jest.fn()}
      />
    </PaperProvider>,
  );

  const amountField = view.getByTestId("amount-field");
  expect(amountField.props.autoFocus).toBe(true);

  const nameField = view.getByPlaceholderText(
    "onboarding.transaction.placeholder.expense",
  );
  expect(nameField.props.autoFocus).toBeFalsy();

  const tree = JSON.stringify(view.toJSON());
  expect(tree.indexOf('"amount-field"')).toBeLessThan(
    tree.indexOf('"onboarding.transaction.placeholder.expense"'),
  );
});

const SAVED_LINE = {
  id: "line-1",
  name: "Courses",
  amount: 100,
  type: "expense" as const,
  expenseType: "fixed" as const,
  isRecurring: true,
};

beforeEach(() =>
  useOnboardingStore.setState({ customTransactions: [SAVED_LINE] }),
);

function showDialog(props: Partial<Parameters<typeof TransactionDialog>[0]>) {
  return render(
    <PaperProvider>
      <TransactionDialog
        kind="expense"
        currency="CHF"
        editing={null}
        onDismiss={jest.fn()}
        {...props}
      />
    </PaperProvider>,
  );
}

const lines = () => useOnboardingStore.getState().customTransactions;

it("writes a new line, then an edit of a line under its own id", async () => {
  const onDismiss = jest.fn();
  jest
    .mocked(createCustomTransaction)
    .mockImplementation((line) => ({ id: "new-line", ...line }));

  const adding = await showDialog({ onDismiss });
  await act(async () => mockTypeAmount(85));
  await fireEvent.changeText(
    adding.getByPlaceholderText("onboarding.transaction.placeholder.expense"),
    " Crèche ",
  );
  await fireEvent.press(adding.getByText("onboarding.transaction.add"));
  await adding.unmount();

  const added = {
    ...SAVED_LINE,
    id: "new-line",
    name: "Crèche",
    amount: 85,
  };
  expect(lines()).toEqual([SAVED_LINE, added]);
  expect(onDismiss).toHaveBeenCalledTimes(1);

  const editing = await showDialog({ editing: SAVED_LINE, onDismiss });
  await act(async () => mockTypeAmount(120));
  await fireEvent.press(editing.getByText("onboarding.transaction.save"));

  expect(lines()).toEqual([{ ...SAVED_LINE, amount: 120 }, added]);
  expect(onDismiss).toHaveBeenCalledTimes(2);
});

/** It is the only way left to take a hand-entered line back out. */
it("offers to delete only a line being edited, and closes after deleting it", async () => {
  const onDismiss = jest.fn();

  const adding = await showDialog({});
  expect(adding.queryByText("onboarding.transaction.remove")).toBeNull();
  await adding.unmount();

  const editing = await showDialog({ editing: SAVED_LINE, onDismiss });
  await fireEvent.press(editing.getByText("onboarding.transaction.remove"));

  expect(lines()).toEqual([]);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("shows the impact block once an amount is typed, with the note only when adding", async () => {
  const adding = await showDialog({});
  expect(
    adding.queryByText("onboarding.transaction.impact.expense"),
  ).toBeNull();

  await act(async () => mockTypeAmount(85));
  expect(
    adding.getByText("onboarding.transaction.impact.expense"),
  ).toBeTruthy();
  await adding.unmount();

  const editing = await showDialog({ editing: SAVED_LINE });
  expect(editing.getByText("budgets.detail.hero.available")).toBeTruthy();
  expect(
    editing.queryByText("onboarding.transaction.impact.expense"),
  ).toBeNull();
});

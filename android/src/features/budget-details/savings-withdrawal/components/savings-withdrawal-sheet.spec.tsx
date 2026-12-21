import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { SavingsWithdrawalSheet } from "./savings-withdrawal-sheet";

const mockMutate = jest.fn();
jest.mock("../withdrawal-mutations", () => ({
  useCreateSavingsWithdrawal: () => ({
    mutate: mockMutate,
    reset: jest.fn(),
    isPending: false,
    isError: false,
  }),
}));
jest.mock("react-native-quick-crypto", () => ({ randomUUID: () => "group-1" }));
jest.mock("@/core/i18n/locale-store", () => {
  const { translateForLocale } = jest.requireActual("@/core/i18n/i18n");
  return {
    useTranslation: () => ({
      t: (key: string, options?: object) =>
        translateForLocale("fr", key, options),
      locale: "fr",
    }),
  };
});

const props = {
  isVisible: true,
  onDismiss: jest.fn(),
  budgetId: "budget-1",
  viewedPeriod: { month: 11, year: 2026 },
  currency: "CHF" as const,
  onWithdrawn: jest.fn(),
};

const sheet = (missingAmount: number) =>
  render(
    <PaperProvider>
      <SavingsWithdrawalSheet {...props} missingAmount={missingAmount} />
    </PaperProvider>,
  );

beforeEach(() => mockMutate.mockClear());

it("opens on what the month is short of and covers exactly that", async () => {
  const view = await sheet(71.5);

  expect(view.getByText("Il te manque en novembre")).toBeTruthy();
  expect(view.getByTestId("amount-field-hero")).toHaveTextContent("71.50");
  expect(view.getByText("+71.50")).toBeTruthy();
  expect(view.getByText("Ce que je mets en place")).toBeTruthy();
  expect(view.getByText("D'où vient l'argent ? (optionnel)")).toBeTruthy();

  await fireEvent.press(view.getByText("Couvrir 71.50 CHF"));
  expect(mockMutate).toHaveBeenCalledWith(
    expect.objectContaining({
      budgetId: "budget-1",
      amount: 71.5,
      incomeName: "Mon épargne",
      groupId: "group-1",
    }),
    expect.any(Object),
  );
});

it("follows the amount typed, and writes nothing while it is empty", async () => {
  const view = await sheet(0);
  const field = view.getByLabelText(/^Montant, /);

  expect(view.queryByText("Ce que je mets en place")).toBeNull();
  await fireEvent.changeText(field, "20");
  expect(view.getByText("Couvrir 20 CHF")).toBeTruthy();
  await fireEvent.changeText(field, "");
  expect(view.getByRole("button", { name: "Confirmer" })).toBeDisabled();
  expect(mockMutate).not.toHaveBeenCalled();
});

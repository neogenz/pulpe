import { fireEvent, render } from "@testing-library/react-native";
import type { TransactionKind } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COMMUN,
  counterpartAccounts,
  LIVRET,
} from "@/core/testing/net-worth-accounts";

import { ExpenseSuggestion } from "./expense-suggestion";

let mockIsFlagOn = true;
const mockAssets = () => counterpartAccounts();
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => mockIsFlagOn,
}));
jest.mock("../net-worth-queries", () => ({
  useNetWorth: () => ({ data: { assets: mockAssets() } }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));

const SENTENCE =
  "Si ces 1’500.00 paient un loyer ou des courses, c'est une Dépense.";

async function show(
  overrides: Partial<{
    kind: TransactionKind;
    savingsGoalId: string | null;
    amount: number | null;
    counterpartId: string | null;
  }> = {},
  onConvert = jest.fn(),
) {
  const view = await render(
    <PaperProvider>
      <ExpenseSuggestion
        kind="saving"
        savingsGoalId={null}
        amount={1500}
        counterpartId={COMPTE_COMMUN}
        currency="CHF"
        onConvert={onConvert}
        {...overrides}
      />
    </PaperProvider>,
  );
  return { view, onConvert };
}

beforeEach(() => {
  mockIsFlagOn = true;
});

describe("ExpenseSuggestion (CA10)", () => {
  it("shows the sentence and converts on the button", async () => {
    const { view, onConvert } = await show();

    expect(view.getByText(SENTENCE)).toBeTruthy();
    await fireEvent.press(view.getByText("En faire une Dépense"));
    expect(onConvert).toHaveBeenCalledTimes(1);
  });

  it("is hidden when the Épargne has a goal", async () => {
    const { view } = await show({ savingsGoalId: "goal-1" });
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it("is hidden on a budget account such as Livret", async () => {
    const { view } = await show({ counterpartId: LIVRET });
    expect(view.queryByText(SENTENCE)).toBeNull();
  });

  it("is hidden without an amount, with a Dépense, with no counterpart or flag off", async () => {
    for (const overrides of [
      { amount: 0 },
      { amount: null },
      { kind: "expense" as const },
      { counterpartId: null },
    ]) {
      const { view } = await show(overrides);
      expect(view.queryByText(SENTENCE)).toBeNull();
    }
    mockIsFlagOn = false;
    const { view } = await show();
    expect(view.queryByText(SENTENCE)).toBeNull();
  });
});

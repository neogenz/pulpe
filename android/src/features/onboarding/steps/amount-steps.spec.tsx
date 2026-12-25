import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { useOnboardingStore } from "../onboarding-store";
import { ChargesStep } from "./charges-step";
import { IncomeStep } from "./income-step";
import { SavingsStep } from "./savings-step";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string) => key,
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/observability/analytics-client", () =>
  jest.requireMock("@/core/observability/analytics"),
);
jest.mock("react-native-quick-crypto", () => ({
  randomUUID: () => "custom-id",
}));
// The real field formats as it goes; these specs care about which answer it writes.
jest.mock("@/core/ui/amount-field", () => {
  const { TextInput } = jest.requireActual("react-native");
  return {
    AmountField: (props: {
      label: string;
      amount: number | null;
      onChange: (amount: number | null) => void;
    }) => (
      <TextInput
        accessibilityLabel={props.label}
        value={props.amount === null ? "" : String(props.amount)}
        onChangeText={(text: string) =>
          props.onChange(text === "" ? null : Number(text))
        }
      />
    ),
  };
});

const answers = () => useOnboardingStore.getState();

function show(step: React.ReactElement) {
  return render(<PaperProvider>{step}</PaperProvider>);
}

beforeEach(() => {
  useOnboardingStore.setState({
    currentStep: "income",
    currency: "CHF",
    monthlyIncome: null,
    housingCosts: null,
    healthInsurance: null,
    phonePlan: null,
    transportCosts: null,
    leasingCredit: null,
    customTransactions: [],
  });
});

type View = Awaited<ReturnType<typeof render>>;

async function fillDialog(view: View, name: string, amount: string) {
  await fireEvent.changeText(
    view.getByLabelText("onboarding.transaction.monthlyAmount"),
    amount,
  );
  await fireEvent.changeText(
    view.getByLabelText("onboarding.transaction.name"),
    name,
  );
}

it("does not move past the income question until an income is typed", async () => {
  const view = await show(<IncomeStep onExit={jest.fn()} />);

  expect(view.getByRole("button", { name: "common.continue" })).toBeDisabled();

  await fireEvent.changeText(
    view.getByLabelText("onboarding.income.monthlyIncome"),
    "5200",
  );
  await fireEvent.press(view.getByRole("button", { name: "common.continue" }));

  expect(answers().monthlyIncome).toBe(5200);
  expect(answers().currentStep).not.toBe("income");
});

it.each([
  [IncomeStep, "onboarding.income.addIncome", "income"],
  [ChargesStep, "onboarding.charges.addExpense", "expense"],
  [SavingsStep, "onboarding.savings.add", "saving"],
] as const)(
  "adds, corrects then removes a hand-entered line (%#)",
  async (Step, addLabel, kind) => {
    const view = await show(<Step onExit={jest.fn()} />);

    await fireEvent.press(view.getByText(addLabel));
    await fillDialog(view, "Ligne test", "120");
    await fireEvent.press(view.getByText("onboarding.transaction.add"));
    expect(answers().customTransactions).toEqual([
      expect.objectContaining({ name: "Ligne test", amount: 120, type: kind }),
    ]);

    await fireEvent.press(view.getByRole("button", { name: /Ligne test/ }));
    await fillDialog(view, "Ligne test", "95");
    await fireEvent.press(view.getByText("onboarding.transaction.save"));
    expect(answers().customTransactions.map((line) => line.amount)).toEqual([
      95,
    ]);

    await fireEvent.press(view.getByRole("button", { name: /Ligne test/ }));
    await fireEvent.press(view.getByText("onboarding.transaction.remove"));
    expect(answers().customTransactions).toEqual([]);
  },
);

it("writes each fixed charge to its own answer", async () => {
  const view = await show(<ChargesStep onExit={jest.fn()} />);
  const fields = {
    "onboarding.charges.rent": "1500",
    "onboarding.charges.healthInsurance": "380",
    "onboarding.charges.phonePlan": "40",
    "onboarding.charges.transport": "90",
    "onboarding.charges.leasingCredit": "250",
  };

  for (const [label, amount] of Object.entries(fields)) {
    await fireEvent.changeText(view.getByLabelText(label), amount);
  }

  expect(answers()).toMatchObject({
    housingCosts: 1500,
    healthInsurance: 380,
    phonePlan: 40,
    transportCosts: 90,
    leasingCredit: 250,
  });
});

it("asks about health insurance in francs only", async () => {
  useOnboardingStore.setState({ currency: "EUR" });

  const view = await show(<ChargesStep onExit={jest.fn()} />);

  expect(view.getByLabelText("onboarding.charges.rent")).toBeTruthy();
  expect(
    view.queryByLabelText("onboarding.charges.healthInsurance"),
  ).toBeNull();
});

it.each([ChargesStep, SavingsStep])(
  "adds a suggestion on one tap and takes it back on the next (%#)",
  async (Step) => {
    const view = await show(<Step onExit={jest.fn()} />);
    const suggestion = () =>
      view.getAllByLabelText(/^onboarding\.suggestions\.\w+, /)[0]!;

    await fireEvent.press(suggestion());
    expect(answers().customTransactions).toHaveLength(1);
    await fireEvent.press(suggestion());
    expect(answers().customTransactions).toHaveLength(0);
  },
);

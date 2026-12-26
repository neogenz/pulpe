import { fireEvent, render } from "@testing-library/react-native";
import type { SavingsPlanSimulatedMonth } from "pulpe-shared";
import { StyleSheet } from "react-native";
import { MD3LightTheme, PaperProvider } from "react-native-paper";

import { GoalPlanApplyRecap } from "./goal-plan-apply-recap";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: object) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/ui/amount-format", () => ({
  formatAmount: (amount: number) => `amount:${amount}`,
  formatCurrency: (amount: number) => `amount:${amount}`,
}));
jest.mock("../../goal-impact", () => ({
  useAvailableAfterSaving: () => ({
    before: 1217.2,
    after: 717.2,
    delta: -500,
    tone: "over",
  }),
}));
jest.mock("@/core/ui/date-format", () => ({
  ...jest.requireActual("@/core/ui/date-format"),
  formatMonthLabel: (month: number, year: number) => `${year}-${month}`,
  formatMonthName: (month: number, year: number) => `${year}-${month}`,
}));

jest.mock("@/core/ui/sheet", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      children,
      footer,
      onBack,
      showsBackButton,
    }: {
      children: React.ReactNode;
      footer: React.ReactNode;
      onBack?: () => void;
      showsBackButton?: boolean;
    }) => (
      <View>
        {showsBackButton === true && onBack !== undefined ? (
          <Pressable testID="form-modal-back" onPress={onBack} />
        ) : null}
        {children}
        {footer}
      </View>
    ),
  };
});

const month = {
  month: 1,
  year: 2027,
  simulatedAmount: 500,
  simulatedCumulative: 500,
  plannedAmount: 0,
  confirmedAmount: 0,
  hasBudget: false,
  isProvisionable: true,
  lines: [],
} as unknown as SavingsPlanSimulatedMonth;

async function setup(
  overrides: {
    isApplying?: boolean;
    changes?: SavingsPlanSimulatedMonth[];
    payDayOfMonth?: number;
  } = {},
) {
  const onDismiss = jest.fn();
  const onConfirm = jest.fn();
  const screen = await render(
    <PaperProvider>
      <GoalPlanApplyRecap
        isVisible
        onDismiss={onDismiss}
        changes={overrides.changes ?? [month]}
        goalName="Voyage"
        progress={{ targetDate: null, months: [] }}
        currency="CHF"
        payDayOfMonth={overrides.payDayOfMonth ?? null}
        isApplying={overrides.isApplying ?? false}
        hasFailed={false}
        onConfirm={onConfirm}
      />
    </PaperProvider>,
  );
  return { screen, onDismiss, onConfirm };
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(2026, 11, 10, 12),
    advanceTimers: true,
  });
});

afterEach(() => jest.useRealTimers());

describe("GoalPlanApplyRecap", () => {
  it("says the current month stays as it is, unless the plan changes it", async () => {
    const untouched = await setup();
    expect(
      untouched.screen.getByText(/currentUntouched.*2026-12/),
    ).toBeTruthy();

    const touched = await setup({
      changes: [{ ...month, month: 12, year: 2026 }, month],
    });
    expect(touched.screen.getByText(/sameEffect.*2027-1/)).toBeTruthy();
    expect(touched.screen.queryByText(/currentUntouched/)).toBeNull();
  });

  // Uncoloured, a native text is black: unreadable on the dark sheet.
  it("draws the new amount in the ink of the theme", async () => {
    const { screen } = await setup();

    expect(
      StyleSheet.flatten(screen.getByText("amount:500").props.style).color,
    ).toBe(MD3LightTheme.colors.onSurface);
  });

  it("reads the current month from the pay day", async () => {
    jest.setSystemTime(new Date(2026, 11, 28, 12));
    const { screen } = await setup({
      changes: [{ ...month, month: 2 }],
      payDayOfMonth: 25,
    });

    expect(screen.getByText(/currentUntouched.*2027-1"/)).toBeTruthy();
  });

  it("steps back to the simulator from the chevron and from cancel", async () => {
    const { screen, onDismiss } = await setup();

    await fireEvent.press(screen.getByTestId("form-modal-back"));
    await fireEvent.press(screen.getByText("common.cancel"));

    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("lists the month to create and writes only on confirm", async () => {
    const { screen, onConfirm } = await setup();

    expect(screen.getAllByText(/2027-1/).length).toBeGreaterThan(0);
    expect(screen.getByText("amount:500")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("goals.recap.confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("says what it creates, how many forecasts it adds and what the first month's disponible becomes", async () => {
    const { screen } = await setup();

    expect(screen.getByText(/^goals\.recap\.creates:/)).toBeTruthy();
    expect(screen.getByText(/^goals\.recap\.additions:/)).toBeTruthy();
    expect(screen.getByText(/^budgets\.impact\.availableOf/)).toBeTruthy();
    expect(screen.getByText("amount:717.2")).toBeTruthy();
  });

  it("speaks for the first month whose disponible moves", async () => {
    const { screen } = await setup({
      changes: [
        { ...month, month: 12, year: 2026, confirmedAmount: 1000 },
        month,
      ],
    });

    expect(
      screen.getByText(/^budgets\.impact\.availableOf.*2027-1/),
    ).toBeTruthy();
  });
});

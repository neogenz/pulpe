import { fireEvent, render, within } from "@testing-library/react-native";
import { getBudgetPeriodForDate } from "pulpe-shared";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { FINANCIAL_COLORS, pulpeLightTheme } from "@/core/ui/theme";

import { RealizedBalanceSheet } from "./realized-balance-sheet";

let mockLocale = "fr";
jest.mock("@/core/i18n/locale-store", () => {
  const { translateForLocale } = jest.requireActual("@/core/i18n/i18n");
  return {
    useTranslation: () => ({
      t: (key: string, options?: object) =>
        translateForLocale(mockLocale, key, options),
      locale: mockLocale,
    }),
  };
});
jest.mock("@/core/ui/haptics", () => ({ hapticSelection: jest.fn() }));
jest.mock("@/core/ui/hero-amount", () => {
  const { Text } = jest.requireActual("react-native");
  const { formatCurrency } = jest.requireActual("@/core/ui/amount-format");
  return {
    HeroAmount: ({ value, currency }: { value: number; currency: "CHF" }) => (
      <Text>{formatCurrency(value, currency)}</Text>
    ),
  };
});
jest.mock("@/core/ui/sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      title,
      children,
      footer,
    }: {
      title: string;
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
        {footer}
      </View>
    ),
  };
});
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({ data: { payDayOfMonth: null } }),
}));

const period = getBudgetPeriodForDate(new Date(), null);
const mockBudgets = [1180, -640, 1420].map((remaining, offset) => {
  const date = new Date(period.year, period.month - 1 + offset, 1);
  return {
    id: `budget-${offset}`,
    month: date.getMonth() + 1,
    year: date.getFullYear(),
    remaining,
  };
});
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => ({ data: mockBudgets }),
}));

const props = {
  isVisible: true,
  onDismiss: jest.fn(),
  metrics: {
    totalIncome: 5000,
    totalExpenses: 4000,
    totalSavings: 300,
    remaining: 1000,
  },
  realized: {
    realizedIncome: 5000,
    realizedSpending: 3080.01,
    realizedSavings: 300,
    realizedBalance: 1499.99,
    checkedItemsCount: 4,
    totalItemsCount: 6,
  },
  currency: "CHF" as const,
} as unknown as React.ComponentProps<typeof RealizedBalanceSheet>;

type Props = Partial<React.ComponentProps<typeof RealizedBalanceSheet>>;
const show = (overrides: Props = {}) =>
  render(
    <PaperProvider theme={pulpeLightTheme}>
      <RealizedBalanceSheet {...props} {...overrides} />
    </PaperProvider>,
  );
type View = Awaited<ReturnType<typeof show>>;

beforeEach(() => {
  mockLocale = "fr";
  useAmountVisibility.setState({ areAmountsHidden: false });
});

/** What each row prints, top to bottom. */
const bridge = (view: View) =>
  within(view.getByTestId("realized-bridge"))
    .getAllByText(/./)
    .map((node) => [node.props.children].flat().join(""));

it("compares with the accounts under the same words as « Le calcul »", async () => {
  const onReconcile = jest.fn();
  const view = await show({ onReconcile });

  await fireEvent.press(view.getByText("Comparer avec mes comptes"));

  expect(onReconcile).toHaveBeenCalledTimes(1);
});

it("carries its title in the language of the app", async () => {
  mockLocale = "de";
  const view = await show();

  expect(view.getByText("Budgetverlauf")).toBeTruthy();
});

it("offers no comparison where there is no active budget", async () => {
  const view = await show();

  expect(view.queryByText("Comparer avec mes comptes")).toBeNull();
});

it("leads from the pointed balance down to what is left to spend", async () => {
  const view = await show();

  expect(bridge(view)).toEqual([
    "Pointé",
    "4 pointées, 2 à pointer",
    "+1’499.99",
    "À venir",
    "Dépenses et épargne",
    "−499.99",
    "Disponible à dépenser",
    "1’000",
  ]);
});

it("adds what is still to come in before what is still to go out", async () => {
  const view = await show({
    realized: {
      ...props.realized,
      realizedIncome: 4000,
      realizedBalance: 499.99,
    },
  });

  expect(bridge(view).filter((text) => /\d$/.test(text))).toEqual([
    "+499.99",
    "+1’000",
    "−499.99",
    "1’000",
  ]);
  expect(view.getByText("À recevoir")).toBeTruthy();
  expect(view.getByText("1’000 encore attendus")).toBeTruthy();
});

it("calls « À venir » expenses only when no income came in beyond the plan", async () => {
  const view = await show({
    realized: {
      ...props.realized,
      realizedIncome: 5200,
      realizedBalance: 1699.99,
    },
  });

  expect(bridge(view)).toEqual([
    "Pointé",
    "4 pointées, 2 à pointer",
    "+1’699.99",
    "À venir",
    "−699.99",
    "Disponible à dépenser",
    "1’000",
  ]);
});

it("lands on a negative disponible when the plan is overspent", async () => {
  const view = await show({ metrics: { ...props.metrics, remaining: -200 } });

  expect(bridge(view)).toEqual([
    "Pointé",
    "4 pointées, 2 à pointer",
    "+1’499.99",
    "À venir",
    "Dépenses et épargne",
    "−1’699.99",
    "Disponible à dépenser",
    "−200",
  ]);
});

it("reads a float residue of the sums as nothing still expected", async () => {
  const view = await show({
    metrics: { ...props.metrics, totalIncome: 0.1 + 0.2 },
    realized: { ...props.realized, realizedIncome: 0.3 },
  });

  expect(view.getByText("Tout est arrivé")).toBeTruthy();
  expect(view.queryByText("À recevoir")).toBeNull();
});

const meters = (view: View) =>
  view.getAllByTestId("realized-meter").map(({ props: { style } }) => style);

it("measures each nature against its plan, with no ochre within it", async () => {
  const view = await show();

  expect(
    view.getByText("Encore 619.99 de marge · sur 3’700 prévus"),
  ).toBeTruthy();
  expect(view.getByText("sur 300 prévus")).toBeTruthy();
  // Income has no bar: there is nothing there not to go past.
  expect(meters(view)).toHaveLength(2);
  const [spending, savings] = meters(view);
  expect(parseFloat(spending.width)).toBeCloseTo(83.24, 1);
  expect(savings.width).toBe("100%");
  for (const { backgroundColor } of [spending, savings]) {
    expect(backgroundColor).toBe(pulpeLightTheme.colors.onSurfaceVariant);
  }
});

it("turns only the spending ochre once it is past its plan", async () => {
  const view = await show({
    realized: {
      ...props.realized,
      realizedSpending: 3802.2,
      realizedSavings: 400,
    },
  });

  expect(view.getByText(/^\+102\.20 au-delà du prévu/)).toBeTruthy();
  expect(
    meters(view).map(
      ({ backgroundColor }) =>
        backgroundColor === FINANCIAL_COLORS.light.overBudget,
    ),
  ).toEqual([true, false]);
  expect(meters(view)[0].width).toBe("100%");
});

it("speaks each row whole, with its currency", async () => {
  const view = await show();

  expect(
    view.getByLabelText("À venir, 499.99 CHF, Dépenses et épargne"),
  ).toBeTruthy();
  expect(
    view.getByLabelText(
      "Dépenses, 3’080.01 CHF, Encore 619.99 de marge · sur 3’700 prévus",
    ),
  ).toBeTruthy();
});

it("prints and speaks no amount, nor any sign, while they are hidden", async () => {
  useAmountVisibility.setState({ areAmountsHidden: true });
  const view = await show();

  expect(bridge(view).filter((text) => text.includes("•"))).toEqual([
    "•••",
    "•••",
    "•••",
  ]);
  expect(view.getByLabelText("À venir, •••, Dépenses et épargne")).toBeTruthy();
  expect(view.queryByText(/\d{3}/)).toBeNull();
});

it("leaves the coming months out of a past month", async () => {
  const past = new Date(period.year, period.month - 2, 1);
  const view = await show({
    period: { month: past.getMonth() + 1, year: past.getFullYear() },
  });

  expect(view.queryByText("Les prochains mois")).toBeNull();
});

it("labels each coming month's bar with its amount", async () => {
  const view = await show();

  for (const label of ["1’180", "−640", "1’420"]) {
    expect(view.getByText(label)).toBeTruthy();
  }
  expect(view.getByText(/^Ça se resserre en/)).toBeTruthy();
});

it("keeps the caption on its own line, so the bars never move under the finger", async () => {
  const view = await show();
  const caption = view.getByText(/^fin /);

  expect(
    StyleSheet.flatten(caption.parent?.props.style).flexDirection,
  ).toBeUndefined();
});

it("reads the tapped month above the bars, in ink unless it is short", async () => {
  const view = await show();
  const colorOf = (text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).color;
  expect(colorOf("1’180 CHF")).toBe(pulpeLightTheme.colors.onSurface);
  const [, tapped] = view.getAllByRole("button");

  await fireEvent.press(tapped);

  expect(tapped.props.accessibilityState).toEqual({ selected: true });
  expect(colorOf("−640 CHF")).toBe(FINANCIAL_COLORS.light.overBudget);
  expect(view.queryByText("1’180 CHF")).toBeNull();
});

it("keeps the month's caption on one line, so the bars never move under the finger", async () => {
  const view = await show();

  expect(view.getByText(/^fin /).props).toEqual(
    expect.objectContaining({ numberOfLines: 1, adjustsFontSizeToFit: true }),
  );
});

it("holds the amounts over the bars near their size in very large text, so none runs into the next", async () => {
  const view = await show();

  for (const amount of ["−640", "1’420"]) {
    expect(view.getByText(amount).props.maxFontSizeMultiplier).toBe(1.1);
  }
});

it("holds the month names under the bars in their column in very large text", async () => {
  const view = await show();
  const name = new Intl.DateTimeFormat("fr", { month: "short" }).format(
    new Date(period.year, period.month - 1, 1),
  );

  expect(view.getByText(name).props.maxFontSizeMultiplier).toBe(1.3);
});

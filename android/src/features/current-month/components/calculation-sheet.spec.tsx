import { fireEvent, render } from "@testing-library/react-native";
import {
  BudgetFormulas,
  type BudgetLine,
  getBudgetPeriodDates,
  type Transaction,
} from "pulpe-shared";

import { gapCauses } from "../calculation-presentation";
import type { CurrentMonthViewModel } from "../current-month-view-model";
import { heroPresentation } from "../home-hero-presentation";
import { CalculationSheet } from "./calculation-sheet";

let mockHidden = false;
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
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => mockHidden,
  useAmountVisibility: (select: (state: object) => boolean) =>
    select({ areAmountsHidden: mockHidden }),
}));
jest.mock("@/core/ui/theme", () => ({
  BRAND_TYPE: { totalFigure: {} },
  LEGEND_LABEL: {},
  SPACING: { xs: 4, sm: 8, md: 16 },
  TABULAR_DIGITS: {},
}));
jest.mock("@/core/ui/amount", () => {
  const { Text } = jest.requireActual("react-native");
  return { Amount: Text };
});
jest.mock("@/core/ui/sheet-parts", () => {
  const { Text, View } = jest.requireActual("react-native");
  const Plain = ({ children }: { children: React.ReactNode }) => (
    <Text>{children}</Text>
  );
  return {
    FormCard: View,
    FormRow: ({
      label,
      caption,
      trailing,
    }: {
      label: string;
      caption?: string;
      trailing: React.ReactNode;
    }) => (
      <View>
        <Text>{label}</Text>
        {caption !== undefined && <Text>{caption}</Text>}
        {trailing}
      </View>
    ),
    SheetLabel: Plain,
    SheetCaption: Plain,
  };
});
jest.mock("@/core/ui/hero-amount", () => {
  const { Text } = jest.requireActual("react-native");
  const { formatCurrency } = jest.requireActual("@/core/ui/amount-format");
  return {
    HeroAmount: ({ value, currency }: { value: number; currency: "CHF" }) => (
      <Text>{formatCurrency(value, currency)}</Text>
    ),
  };
});
jest.mock("@/core/ui/action-button", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ActionButton: ({
      children,
      onPress,
    }: {
      children: React.ReactNode;
      onPress: () => void;
    }) => (
      <Pressable onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});
jest.mock("@/core/ui/sheet", () => {
  const { View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      children,
      footer,
    }: {
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <View>
        {children}
        {footer}
      </View>
    ),
  };
});
jest.mock("react-native-paper", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    Text,
    useTheme: () => ({
      colors: {
        onSurface: "black",
        onSurfaceVariant: "gray",
        primary: "green",
      },
    }),
  };
});

const line = (
  id: string,
  name: string,
  kind: BudgetLine["kind"],
  amount: number,
) => ({ id, name, kind, amount, recurrence: "fixed" }) as BudgetLine;
const movement = (
  name: string,
  amount: number,
  budgetLineId: string | null = null,
  kind: Transaction["kind"] = "expense",
) =>
  ({
    id: name,
    name,
    amount,
    kind,
    budgetLineId,
  }) as Transaction;

const budgetLines = [
  line("salary", "Salaire", "income", 6000),
  line("groceries", "Courses", "expense", 500),
  line("savings", "Épargne", "saving", 300),
];
const transactions = [
  movement("Supermarché", 650, "groceries"),
  movement("Resto", 40),
  movement("Cadeau", 80),
];
// The month's own metrics, as the view model computes them: the formula has to land on them.
const metrics = BudgetFormulas.calculateAllMetrics(
  budgetLines,
  transactions,
  200,
);
const viewModel = {
  metrics,
  realized: { realizedBalance: 1234.5 },
  trajectory: null,
} as unknown as CurrentMonthViewModel;

function renderSheet(onReconcile?: () => void) {
  return render(
    <CalculationSheet
      isVisible
      onDismiss={jest.fn()}
      viewModel={viewModel}
      presentation={heroPresentation({
        estimatedBalance: metrics.remaining,
        fallbackPlannedBalance: 5400,
        trajectory: null,
      })}
      budgetLines={budgetLines}
      transactions={transactions}
      currency="CHF"
      month={11}
      year={2026}
      budgets={[{ id: "oct", month: 10, year: 2026 }]}
      periodEnd={getBudgetPeriodDates(11, 2026, null).endDate}
      onReconcile={onReconcile}
    />,
  );
}

beforeEach(() => {
  mockHidden = false;
});

it("writes the disponible as a formula that adds up to it", async () => {
  const view = await renderSheet();

  expect(metrics.remaining).toBe(5130);
  expect(view.getByText("Disponible à dépenser en novembre")).toBeTruthy();
  expect(view.getByText("5’130 CHF")).toBeTruthy();
  for (const [title, amount] of [
    ["Salaire", "+6’000"],
    ["Report d'octobre", "+200"],
    ["Dépenses prévues", "−650"],
    ["Imprévus", "−120"],
    ["Épargne prévue", "−300"],
    ["Disponible à dépenser", "5’130"],
  ]) {
    expect(view.getByText(title)).toBeTruthy();
    expect(view.getByText(amount)).toBeTruthy();
  }
  expect(view.getByText("Le plus haut entre prévu et dépensé")).toBeTruthy();
  expect(view.getByText("Sans prévision")).toBeTruthy();
});

it("explains the gap to the plan by its overruns and unplanned expenses", async () => {
  const view = await renderSheet();

  expect(view.getByText("Par rapport à ton plan")).toBeTruthy();
  expect(view.getByText("Écart au plan")).toBeTruthy();
  expect(view.getByText("−270")).toBeTruthy();
  expect(view.getByText("Prévu au départ : 5’400")).toBeTruthy();
  expect(view.getByText("Courses +150, Cadeau 80 et Resto 40.")).toBeTruthy();
});

it("leads from the pointed balance to the reconciliation", async () => {
  const onReconcile = jest.fn();
  const view = await renderSheet(onReconcile);

  expect(
    view.getByText(
      "Ton solde pointé : 1’234.50, ce que donnent tes mouvements pointés.",
    ),
  ).toBeTruthy();
  await fireEvent.press(view.getByText("Comparer avec mes comptes"));
  expect(onReconcile).toHaveBeenCalledTimes(1);
});

it("offers no reconciliation without a loaded budget", async () => {
  const view = await renderSheet();
  expect(view.queryByText("Comparer avec mes comptes")).toBeNull();
});

it("hides the signs and what was spent where while amounts are hidden", async () => {
  mockHidden = true;
  const view = await renderSheet();

  expect(view.queryByText(/^[+−]•••$/)).toBeNull();
  expect(view.queryByText(/Courses/)).toBeNull();
});

it("names the spending and savings overruns, then what no prévision covers", () => {
  const t = (key: string, options?: object) =>
    jest
      .requireActual("@/core/i18n/i18n")
      .translateForLocale("fr", key, options);
  const plain = (value: number) => String(value);
  const lines = [
    line("courses", "Courses", "expense", 400),
    line("pilier", "3e pilier", "saving", 500),
    line("sorties", "Sorties", "expense", 100),
    line("salaire", "Salaire", "income", 6000),
  ];
  const movements = [
    movement("Migros", 464, "courses"),
    movement("Virement 3a", 600, "pilier", "saving"),
    movement("Cinéma", 80, "sorties"),
    movement("Paie", 6500, "salaire", "income"),
    movement("Tirelire", 50, null, "saving"),
    movement("Remboursement", 30, null, "income"),
  ];

  expect(gapCauses(t, [], [], plain)).toBeNull();
  expect(gapCauses(t, lines, movements, plain)).toBe(
    "3e pilier +100, Courses +64 et Tirelire 50.",
  );
  expect(
    gapCauses(t, lines, [...movements, movement("Café", 6.5)], plain),
  ).toBe("3e pilier +100, Courses +64 et 2 autres.");
});

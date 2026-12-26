import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { BudgetDetailHero } from "./budget-detail-hero";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));

const BOARD_METRICS = {
  available: 6540,
  totalExpenses: 5182.8,
  totalSavings: 1088,
  remaining: 1357.2,
} as never;
const SHORT_METRICS = {
  available: 6540,
  totalExpenses: 6611.5,
  totalSavings: 1088,
  remaining: -71.5,
} as never;

async function renderHero(
  props: Partial<React.ComponentProps<typeof BudgetDetailHero>> = {},
) {
  return render(
    <PaperProvider>
      <BudgetDetailHero
        metrics={BOARD_METRICS}
        currency="CHF"
        overrun={0}
        note={null}
        isUpcoming={false}
        onPressCalculation={jest.fn()}
        {...props}
      />
    </PaperProvider>,
  );
}

it("names the figure « Disponible à dépenser » and opens its calculation", async () => {
  const onPressCalculation = jest.fn();
  const view = await renderHero({ onPressCalculation });

  expect(view.getByText("Disponible à dépenser")).toBeOnTheScreen();
  await fireEvent.press(view.getByTestId("budget-calculation-link"));
  expect(onPressCalculation).toHaveBeenCalledTimes(1);
});

it("highlights the figure and leans the note out while the month holds", async () => {
  const view = await renderHero({ note: "pour 21 jours" });

  expect(
    view.getByTestId("text-highlight", { includeHiddenElements: true }),
  ).toBeOnTheScreen();
  expect(view.getByText("pour 21 jours")).toBeOnTheScreen();
});

it("calls a month that has not started a projection", async () => {
  const view = await renderHero({ isUpcoming: true, note: "dans 22 jours" });

  expect(view.getByText("Disponible prévu")).toBeOnTheScreen();
  expect(view.getByText("dans 22 jours")).toBeOnTheScreen();
});

it("turns a short month into « À combler », with no highlight, no note, and the way to cover it", async () => {
  const onCover = jest.fn();
  const view = await renderHero({
    metrics: SHORT_METRICS,
    note: "pour 21 jours",
    onCover,
  });

  expect(view.getByText("À combler")).toBeOnTheScreen();
  expect(view.getByText(/^−71/)).toBeOnTheScreen();
  expect(
    view.queryByTestId("text-highlight", { includeHiddenElements: true }),
  ).toBeNull();
  expect(view.queryByText("pour 21 jours")).toBeNull();
  await fireEvent.press(view.getByTestId("budget-cover-with-savings"));
  expect(onCover).toHaveBeenCalledTimes(1);
});

it("offers no cover button where the month cannot be covered", async () => {
  const view = await renderHero({ metrics: SHORT_METRICS });

  expect(view.queryByTestId("budget-cover-with-savings")).toBeNull();
});

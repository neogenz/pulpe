import { fireEvent, render } from "@testing-library/react-native";
import { type BudgetLine, calculateBalanceTrajectory } from "pulpe-shared";
import { State } from "react-native-gesture-handler";
import {
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { todayLabelPosition } from "../balance-chart-scale";
import type { TrendedTrajectory } from "../current-month-view-model";
import { BalanceTrajectoryChart } from "./balance-trajectory-chart";

jest.mock("@shopify/react-native-skia", () => ({
  Circle: () => null,
  DashPathEffect: () => null,
  Line: () => null,
  vec: jest.fn(),
  Skia: { Path: { MakeFromSVGString: () => null } },
  Path: () => null,
}));
jest.mock("victory-native", () => {
  const { View } = jest.requireActual("react-native");
  return {
    CartesianChart: ({
      children,
    }: {
      children: (args: object) => React.ReactNode;
    }) =>
      children({
        points: { real: [] },
        chartBounds: { top: 0, bottom: 150 },
        xScale: (value: number) => value,
        yScale: (value: number) => value,
      }),
    Area: () => <View testID="chart-area" />,
    Line: () => <View testID="chart-stroke" />,
  };
});
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

function trajectory(today: number): TrendedTrajectory {
  return {
    landing: [{ day: 0, balance: 500 }],
    real: [
      { day: 0, balance: 500 },
      { day: today, balance: 500 },
    ],
    plannedAvailable: 500,
    driftDate: null,
    plannedOutflows: 400,
    today,
    totalDays: 30,
    plannedBalance: 500,
    estimatedBalance: 500,
    drift: 0,
    trend: 500,
  };
}

const period = {
  startDate: new Date(2026, 6, 25),
  endDate: new Date(2026, 7, 24),
};

function layout(width: number) {
  return { nativeEvent: { layout: { x: 0, y: 0, width, height: 16 } } };
}

async function renderMeasured(today: number) {
  const view = await render(
    <BalanceTrajectoryChart
      trajectory={trajectory(today)}
      period={period}
      reading={null}
      accessibilityLabel="spoken trajectory"
    />,
  );
  await fireEvent(view.getByRole("image"), "layout", layout(300));
  await fireEvent(
    view.getByTestId("chart-caption-today"),
    "layout",
    layout(70),
  );
  return view;
}

it("prints the period's two ends in short form and today beside the dot", async () => {
  const view = await renderMeasured(15);

  expect(view.getByText("25 juil.")).toBeTruthy();
  expect(view.getByText("24 août")).toBeTruthy();
  expect(view.getByText("home.hero.chart.today")).toBeTruthy();
  expect(view.getByTestId("chart-caption-today")).toHaveStyle({ left: 166 });
});

it("exposes the label it is given on the image element", async () => {
  const view = await renderMeasured(15);

  expect(view.getByRole("image")).toHaveProp(
    "accessibilityLabel",
    "spoken trajectory",
  );
});

it("reads the day under a held finger before it moves", async () => {
  const onScrub = jest.fn();
  const view = await render(
    <BalanceTrajectoryChart
      trajectory={trajectory(15)}
      period={period}
      reading={null}
      accessibilityLabel="spoken trajectory"
      onScrub={onScrub}
    />,
  );
  await fireEvent(view.getByRole("image"), "layout", layout(300));

  // Activation alone, as when the hold timer fires with the finger still.
  fireGestureHandler(getByGestureTestId("balance-scrub"), [
    { state: State.BEGAN, x: 150 },
    { state: State.ACTIVE, x: 150 },
    { state: State.END, x: 150 },
  ]);

  expect(onScrub.mock.calls).toEqual([[15], [null]]);
});

describe("todayLabelPosition", () => {
  const input = {
    plotWidth: 300,
    plotHeight: 150,
    domain: [0, 100] as [number, number],
    totalDays: 30,
    dot: { day: 15, balance: 50 },
    label: { width: 70, height: 20 },
  };

  it("sits up and to the right of the dot", () => {
    expect(todayLabelPosition(input)).toEqual({ left: 166, top: 49 });
  });

  it("is pulled back inside the plot near the right edge", () => {
    expect(
      todayLabelPosition({ ...input, dot: { day: 30, balance: 50 } }).left,
    ).toBe(230);
  });

  it("never rises above the plot", () => {
    expect(
      todayLabelPosition({ ...input, dot: { day: 15, balance: 100 } }).top,
    ).toBe(0);
  });
});

describe("the real stroke and its area", () => {
  // Built by the shared calculation: a hand-written trajectory of one reading
  // is a shape it never returns.
  async function renderOn(referenceDate: Date) {
    const computed = calculateBalanceTrajectory({
      budgetLines: [
        { id: "salary", kind: "income", amount: 5000 },
        { id: "rent", kind: "expense", amount: 1800 },
      ] as BudgetLine[],
      transactions: [],
      budget: { month: 8, year: 2026 },
      payDayOfMonth: 25,
      referenceDate,
    });
    if (computed === null) throw new Error("outside the period");
    return render(
      <BalanceTrajectoryChart
        trajectory={{ ...computed, trend: computed.estimatedBalance }}
        period={period}
        reading={null}
        accessibilityLabel="spoken trajectory"
      />,
    );
  }

  it("are left out on the first day, which draws its dot alone", async () => {
    const view = await renderOn(new Date(2026, 6, 25, 12));

    expect(view.queryByTestId("chart-area")).toBeNull();
    expect(view.queryByTestId("chart-stroke")).toBeNull();
  });

  it("are drawn from the second day on", async () => {
    const view = await renderOn(new Date(2026, 6, 26, 12));

    expect(view.getByTestId("chart-area")).toBeTruthy();
    expect(view.getByTestId("chart-stroke")).toBeTruthy();
  });
});

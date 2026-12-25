import { act, fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { FINANCIAL_COLORS, pulpeLightTheme } from "@/core/ui/theme";

import type { HeroPresentation } from "../home-hero-presentation";
import { lastHeroHeight, lastHeroShape } from "../home-hero-shape";
import { HomeHeroCard } from "./home-hero-card";

jest.mock("victory-native", () => ({
  CartesianChart: () => null,
  Area: () => null,
  Line: () => null,
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticCommit: jest.fn(),
  hapticSelection: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));

const presentation: HeroPresentation = {
  plannedBalance: 1000,
  estimatedBalance: 1240.5,
  variance: 240.5,
  verdict: "gain",
  driftDate: null,
};

const trajectory = {
  landing: [{ day: 0, balance: 1000 }],
  real: [
    { day: 0, balance: 1000 },
    { day: 12, balance: 900 },
  ],
  plannedAvailable: 1000,
  driftDate: null,
  plannedOutflows: 800,
  today: 12,
  totalDays: 31,
  plannedBalance: 1000,
  estimatedBalance: 1240.5,
  drift: 240.5,
  trend: 1100,
};

const period = {
  startDate: new Date(2026, 6, 25),
  endDate: new Date(2026, 7, 24),
};

function renderHero(props: Partial<React.ComponentProps<typeof HomeHeroCard>>) {
  return render(
    <PaperProvider theme={pulpeLightTheme}>
      <HomeHeroCard
        presentation={presentation}
        trajectory={trajectory}
        period={period}
        currency="CHF"
        overrunCount={0}
        onPressCalculation={jest.fn()}
        {...props}
      />
    </PaperProvider>,
  );
}

async function layOutChart(view: Awaited<ReturnType<typeof renderHero>>) {
  await fireEvent(view.getByRole("image"), "layout", {
    nativeEvent: { layout: { width: 390, height: 150 } },
  });
}

beforeEach(() => useAmountVisibility.setState({ areAmountsHidden: false }));

it("shows the estimate, what it is, the verdict, the rhythm and the chart's words", async () => {
  const onPressCalculation = jest.fn();
  const view = await renderHero({ onPressCalculation });
  await layOutChart(view);

  // The figure keeps its centimes; the thousands separator is the locale's.
  expect(view.getByText(/1.?240/)).toBeTruthy();
  expect(view.getByText(/^home\.hero\.caption:/)).toBeTruthy();
  expect(view.getByText(/^home\.hero\.verdict\.gain/)).toBeTruthy();
  expect(view.getByText(/^home\.hero\.rhythm\.pace:/)).toBeTruthy();
  expect(view.getByText("25 juil.")).toBeTruthy();
  expect(view.getByText("home.hero.chart.today")).toBeTruthy();
  expect(view.getByText("24 août")).toBeTruthy();

  await fireEvent.press(view.getByText("home.hero.calculation"));
  expect(onPressCalculation).toHaveBeenCalledTimes(1);
});

it("leaves the eye to the bar: the card holds no control but its link", async () => {
  const view = await renderHero({});

  expect(view.queryByLabelText("home.hero.hideAmounts")).toBeNull();
});

it("goes quiet while forecasts are overrun: « À faire » says it", async () => {
  const view = await renderHero({ overrunCount: 2 });

  expect(view.queryByText(/^home\.hero\.verdict/)).toBeNull();
  expect(view.queryByText(/^home\.hero\.rhythm/)).toBeNull();
  expect(view.getByText(/1.?240/)).toBeTruthy();
});

it("turns a short month ochre, drops the sentence and offers the savings", async () => {
  const onCover = jest.fn();
  const view = await renderHero({
    presentation: {
      ...presentation,
      estimatedBalance: -71.5,
      verdict: "overrun",
    },
    onCover,
  });

  expect(view.getByText(/^home\.hero\.captionShort:/)).toBeTruthy();
  expect(view.getByText(/71\.50/)).toHaveStyle({
    color: FINANCIAL_COLORS.light.overBudget,
  });
  expect(view.queryByText(/^home\.hero\.verdict/)).toBeNull();

  await fireEvent.press(view.getByText("budgets.actions.withdrawal.cover"));
  expect(onCover).toHaveBeenCalledTimes(1);
});

it("says « pile sur ton plan » with its tag on the first month, chart included", async () => {
  const view = await renderHero({ startsFresh: true });
  await layOutChart(view);

  expect(view.getByText(/^home\.hero\.verdict\.onPlan/)).toBeTruthy();
  expect(view.queryByText(/home\.hero\.rhythm/)).toBeNull();
  expect(view.getByText("home.hero.chart.today")).toBeTruthy();
});

it("keeps the captions while the amounts are masked", async () => {
  useAmountVisibility.setState({ areAmountsHidden: true });
  const view = await renderHero({});
  await layOutChart(view);

  expect(view.queryByText(/1.?240/)).toBeNull();
  // The mask alone, like every other masked amount: no currency read out.
  expect(view.getByLabelText("•••")).toBeTruthy();
  expect(view.getByText(/^home\.hero\.verdict/)).toBeTruthy();
  expect(view.queryByText(/^home\.hero\.rhythm/)).toBeNull();
  expect(view.getByText("25 juil.")).toBeTruthy();
  expect(view.getByText("home.hero.chart.today")).toBeTruthy();
});

it.each(["gain", "overrun", "onPlan"] as const)(
  "writes the %s sentence in ink: ochre is kept for what is exceeded",
  async (verdict) => {
    const view = await renderHero({
      presentation: { ...presentation, verdict },
    });

    expect(
      view.getByText(new RegExp(`^home\\.hero\\.verdict\\.${verdict}`)),
    ).toHaveStyle({ color: pulpeLightTheme.colors.onSurface });
  },
);

it("reads the rhythm tail in the support ink", async () => {
  const view = await renderHero({});

  expect(view.getByText(/home\.hero\.rhythm\.pace:/)).toHaveStyle({
    color: pulpeLightTheme.colors.onSurfaceVariant,
  });
});

const short = { ...presentation, estimatedBalance: -71.5 };

it.each([
  ["pace", {}],
  ["sentence", { startsFresh: true }],
  ["cover", { presentation: short, onCover: jest.fn() }],
  ["none", { presentation: short }],
  ["none", { overrunCount: 1 }],
])(
  "remembers what it shows for the next opening (%s)",
  async (shape, props) => {
    await renderHero(props);

    expect(lastHeroShape()).toBe(shape);
  },
);

it("remembers the sentence alone once the amounts are hidden", async () => {
  await renderHero({});
  expect(lastHeroShape()).toBe("pace");

  await act(async () =>
    useAmountVisibility.setState({ areAmountsHidden: true }),
  );

  expect(lastHeroShape()).toBe("sentence");
});

it("remembers how tall it is above the curve for the next opening", async () => {
  const view = await renderHero({});

  await fireEvent(view.getByTestId("home-hero-top"), "layout", {
    nativeEvent: { layout: { width: 411, height: 311.5 } },
  });

  expect(lastHeroHeight()).toBe(311.5);
});

import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { V2_COLORS, FINANCIAL_COLORS, pulpeLightTheme } from "@/core/ui/theme";

import { MonthSplit, monthGauge } from "./month-split";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));

// The two months of the boards: 6’540 of income, 79 % then 101 % of it committed.
const NORMAL = { expenses: 4094.8, savings: 1088, available: 1357.2 };
const SHORT = { expenses: 5523.5, savings: 1088, available: -71.5 };

describe("monthGauge", () => {
  it("shares the income between ink and what remains", () => {
    const gauge = monthGauge(NORMAL.expenses, NORMAL.savings, NORMAL.available);

    expect(gauge.inkShare).toBeCloseTo(0.7925, 4);
    expect(gauge.engagedPercent).toBe(79);
    expect(gauge.isShort).toBe(false);
  });

  it("turns the track ochre when the month is short, the ink being the income's share of what is committed", () => {
    const gauge = monthGauge(SHORT.expenses, SHORT.savings, SHORT.available);

    expect(gauge.inkShare).toBeCloseTo(0.9892, 4);
    expect(gauge.engagedPercent).toBe(101);
    expect(gauge.isShort).toBe(true);
  });

  it("draws no ink and cites no percentage when there is no income to share", () => {
    expect(monthGauge(0, 0, 0)).toEqual({
      inkShare: 0,
      overrunShare: 0,
      isShort: false,
      engagedPercent: null,
    });
  });
});

async function renderSplit(
  parts: { expenses: number; savings: number; available: number },
  expensesLabel?: string,
) {
  return render(
    <PaperProvider theme={pulpeLightTheme}>
      <MonthSplit {...parts} currency="CHF" expensesLabel={expensesLabel} />
    </PaperProvider>,
  );
}

describe("MonthSplit", () => {
  it("says the whole month in one legend line", async () => {
    const view = await renderSplit(NORMAL);

    expect(view.getByText("79 % engagé")).toBeTruthy();
    expect(view.getByText("Dépenses 4’094.80 · Épargne 1’088")).toBeTruthy();
  });

  it("stacks the two parts when the line is too short for both, with no dot left over", async () => {
    const view = await renderSplit(NORMAL);
    await fireEvent(
      view.getByText("Dépenses 4’094.80 · Épargne 1’088"),
      "textLayout",
      { nativeEvent: { lines: [{}, {}] } },
    );

    expect(view.getByText("Dépenses 4’094.80\nÉpargne 1’088")).toBeTruthy();
  });

  it("says a month that is short as 101 % committed", async () => {
    const view = await renderSplit(SHORT);

    expect(view.getByText("101 % engagé")).toBeTruthy();
    expect(view.getByText(/^Dépenses 5’523\.50/)).toBeTruthy();
  });

  it("does not cite a part at zero, nor the dot between two", async () => {
    const view = await renderSplit({ ...NORMAL, savings: 0 });

    expect(view.getByText(/^Dépenses/)).toBeTruthy();
    expect(view.queryByText(/Épargne|·/)).toBeNull();
  });

  it("names the expenses part as the screen asks", async () => {
    const view = await renderSplit(NORMAL, "Charges");

    expect(view.getByText(/^Charges 4’094\.80/)).toBeTruthy();
    expect(view.queryByText(/^Dépenses/)).toBeNull();
  });

  it("reads the gauge as one image, the income first", async () => {
    const view = await renderSplit(NORMAL);

    expect(view.getByRole("image").props.accessibilityLabel).toBe(
      "Sur 6’540 : dépenses 4’094.80, épargne 1’088, disponible 1’357.20",
    );
  });

  it("says what is missing instead of a negative balance", async () => {
    const view = await renderSplit(SHORT);

    expect(view.getByRole("image").props.accessibilityLabel).toBe(
      "Sur 6’540 : dépenses 5’523.50, épargne 1’088, il manque 71.50",
    );
  });

  it("paints what remains in green, with ink and a paper joint over it", async () => {
    const view = await renderSplit(NORMAL);
    const track = view.getByRole("image");

    expect(track).toHaveStyle({
      backgroundColor: V2_COLORS.light.gaugeRemaining,
      height: 10,
    });
    const [ink, joint] = track.children as unknown as {
      props: { style: Record<string, unknown> };
    }[];
    expect(ink.props.style).toMatchObject({
      backgroundColor: pulpeLightTheme.colors.onSurface,
      width: expect.stringMatching(/^79\.2/),
    });
    expect(joint.props.style).toMatchObject({
      width: 2,
      backgroundColor: pulpeLightTheme.colors.background,
    });
  });

  it("turns the tip of the ink ochre by what the envelopes went past (81 %)", async () => {
    // The `Budget-mois-previsions-depassees` board: 108.70 past the plan of 6’540.
    const view = await render(
      <PaperProvider>
        <MonthSplit
          expenses={4203.5}
          savings={1088}
          available={1248.5}
          overrun={108.7}
          currency="CHF"
        />
      </PaperProvider>,
    );
    const track = view.getByRole("image");

    const [ink, , tip] = track.children as unknown as {
      props: { style: Record<string, unknown> };
    }[];
    expect(ink.props.style).toMatchObject({
      width: expect.stringMatching(/^79\.2/),
    });
    expect(tip.props.style).toMatchObject({
      backgroundColor: FINANCIAL_COLORS.light.overBudget,
      width: expect.stringMatching(/^1\.6/),
    });
    expect(view.getByText("81 %")).toBeOnTheScreen();
  });

  it("draws no tip when nothing overran, nor on a month that is short", async () => {
    const calm = await renderSplit(NORMAL);
    const short = await render(
      <PaperProvider>
        <MonthSplit {...SHORT} overrun={300} currency="CHF" />
      </PaperProvider>,
    );

    expect(calm.queryByTestId("gauge-overrun")).toBeNull();
    expect(short.queryByTestId("gauge-overrun")).toBeNull();
  });

  it("paints the whole track ochre when the month is short", async () => {
    const view = await renderSplit(SHORT);

    expect(view.getByRole("image")).toHaveStyle({
      backgroundColor: FINANCIAL_COLORS.light.overBudget,
    });
  });
});

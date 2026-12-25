import { fireEvent, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { toggleAmountVisibility } from "./amount-visibility";
import { HeroAmount, notePlacement } from "./hero-amount";
import { FINANCIAL_COLORS, pulpeLightTheme } from "./theme";

const Pulpe = ({ children }: { children: ReactNode }) => (
  <PaperProvider theme={pulpeLightTheme}>{children}</PaperProvider>
);

const colorOf = (
  view: Awaited<ReturnType<typeof render>>,
  text: string | RegExp,
) => StyleSheet.flatten(view.getByText(text).props.style).color;

it("sets the whole part large and the cents smaller", async () => {
  const view = await render(<HeroAmount value={1357.2} currency="CHF" />);

  expect(
    StyleSheet.flatten(view.getByText(".20").props.style).fontSize,
  ).toBeLessThan(
    StyleSheet.flatten(view.getByText(/1’357/).props.style).fontSize,
  );
  expect(view.getByText("CHF")).toBeOnTheScreen();
});

it("sets the cents smaller in euros too, written after a comma", async () => {
  const view = await render(<HeroAmount value={1357.2} currency="EUR" />);

  expect(
    StyleSheet.flatten(view.getByText(",20").props.style).fontSize,
  ).toBeLessThan(
    StyleSheet.flatten(view.getByText(/357/).props.style).fontSize,
  );
});

it("draws the cents of the Accueil figure in the secondary ink, and the month's in the figure's", async () => {
  const home = await render(
    <HeroAmount value={1357.2} currency="CHF" size="home" />,
    { wrapper: Pulpe },
  );
  expect(colorOf(home, ".20")).toBe(pulpeLightTheme.colors.onSurfaceVariant);
  expect(colorOf(home, /1’357/)).toBe(pulpeLightTheme.colors.onSurface);
  const month = await render(<HeroAmount value={1357.2} currency="CHF" />, {
    wrapper: Pulpe,
  });
  expect(colorOf(month, ".20")).toBe(pulpeLightTheme.colors.onSurface);
});

it("reads the amount once, as a single element", async () => {
  const view = await render(<HeroAmount value={1357.2} currency="CHF" />);

  expect(view.getByLabelText("1’357.20 CHF")).toBeOnTheScreen();
});

it("highlights a positive figure", async () => {
  const view = await render(
    <HeroAmount value={1357.2} currency="CHF" isHighlighted />,
  );

  expect(
    view.getByTestId("text-highlight", { includeHiddenElements: true }),
  ).toBeOnTheScreen();
});

it("keeps a highlighted figure from outgrowing its band at the largest text sizes", async () => {
  const view = await render(
    <HeroAmount value={1357.2} currency="CHF" isHighlighted />,
  );

  expect(view.getByText(/1’357/).props.maxFontSizeMultiplier).toBe(1.3);
  const plain = await render(<HeroAmount value={1357.2} currency="CHF" />);
  expect(plain.getByText(/1’357/).props.maxFontSizeMultiplier).toBeUndefined();
});

it("signs a deficit in ochre and never highlights it", async () => {
  const view = await render(
    <HeroAmount value={-71.5} currency="CHF" isHighlighted />,
  );

  expect(view.getByText(/^−71/)).toBeOnTheScreen();
  expect(colorOf(view, "CHF")).not.toBe(FINANCIAL_COLORS.light.overBudget);
  expect(StyleSheet.flatten(view.getByText(/^−71/).props.style).color).toBe(
    FINANCIAL_COLORS.light.overBudget,
  );
  expect(
    view.queryByTestId("text-highlight", { includeHiddenElements: true }),
  ).toBeNull();
});

it("shrinks a figure too long for the row instead of pushing its currency off the screen", async () => {
  const view = await render(
    <HeroAmount value={-986654.32} currency="CHF" size="home" />,
  );
  const styleOf = (text: string | RegExp) =>
    StyleSheet.flatten(view.getByText(text).props.style);

  expect(view.getByText(/^−986/).props.adjustsFontSizeToFit).toBe(true);
  expect(styleOf(/^−986/).flexShrink).toBe(1);
  expect(styleOf("CHF").flexShrink).toBeUndefined();
});

it("shows the mask, and no cents, while amounts are hidden", async () => {
  toggleAmountVisibility();
  try {
    const view = await render(
      <HeroAmount value={1357.2} currency="CHF" isHighlighted />,
    );

    expect(view.getByText("•••")).toBeOnTheScreen();
    expect(view.queryByText(".20")).toBeNull();
  } finally {
    toggleAmountVisibility();
  }
});

describe("the note beside the figure", () => {
  const ROW = 379;

  /** Where « CHF » ends for 45, 500, 1’271.60 and 12’345.60, about. */
  it.each([116, 152, 214, 290])(
    "ends its arrow just past the currency (%d dp)",
    (figureEnd) => {
      const { arrowTip, textEnd } = notePlacement(figureEnd, ROW);

      expect(arrowTip).toBe(figureEnd + 10);
      expect(textEnd).toBeGreaterThan(arrowTip);
      expect(textEnd).toBeLessThanOrEqual(ROW);
    },
  );

  it("keeps the arrow and the words inside the row of a figure as wide as it", () => {
    const { arrowTip, textEnd } = notePlacement(ROW, ROW);

    expect(arrowTip + 24).toBeLessThanOrEqual(ROW);
    expect(textEnd).toBeLessThanOrEqual(ROW);
  });

  it("starts the words of a short figure at the row's edge, never off the screen", async () => {
    const WORDS = 340;
    const view = await render(
      <HeroAmount value={0} currency="CHF" note="encore 3’000 à mettre" />,
    );
    const sizes = [
      [view.getByTestId("noted-figure"), 80],
      [view.getByTestId("noted-figure").parent as never, ROW],
      [view.getByTestId("figure-note-words"), WORDS],
    ] as const;
    for (const [target, width] of sizes)
      await fireEvent(target, "layout", { nativeEvent: { layout: { width } } });

    const { right } = StyleSheet.flatten(
      view.getByTestId("figure-note-words").props.style,
    );
    expect(ROW - right - WORDS).toBe(0);
  });

  it("follows the measured figure, and stays hidden until it is measured", async () => {
    const view = await render(
      <HeroAmount value={45} currency="CHF" note="pour 9 jours" />,
    );
    const styleOf = (testID: string) =>
      StyleSheet.flatten(
        view.getByTestId(testID, { includeHiddenElements: true }).props.style,
      );
    const measure = (target: Parameters<typeof fireEvent>[0], width: number) =>
      fireEvent(target, "layout", { nativeEvent: { layout: { width } } });
    expect(styleOf("figure-note-arrow").left).toBeLessThan(-1000);

    const figure = view.getByTestId("noted-figure");
    await measure(figure, 116);
    await measure(figure.parent as never, ROW);

    expect(styleOf("figure-note-arrow")).toMatchObject({ left: 118 });
    expect(styleOf("figure-note-words")).toMatchObject({ right: ROW - 194 });
  });
});

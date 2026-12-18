import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { toggleAmountVisibility } from "./amount-visibility";
import { HeroAmount } from "./hero-amount";
import { FINANCIAL_COLORS } from "./theme";

const colorOf = (view: Awaited<ReturnType<typeof render>>, text: string) =>
  StyleSheet.flatten(view.getByText(text).props.style).color;

it("sets the whole part large and the cents smaller", async () => {
  const view = await render(<HeroAmount value={1357.2} currency="CHF" />);

  expect(
    StyleSheet.flatten(view.getByText(".20").props.style).fontSize,
  ).toBeLessThan(
    StyleSheet.flatten(view.getByText(/1’357/).props.style).fontSize,
  );
  expect(view.getByText("CHF")).toBeOnTheScreen();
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

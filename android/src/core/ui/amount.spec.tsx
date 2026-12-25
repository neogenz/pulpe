import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { MD3LightTheme } from "react-native-paper";

import { Amount } from "./amount";
import { TABULAR_DIGITS } from "./theme";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));

afterEach(() => {
  mockFontScale = 1;
});

it("sets tabular figures on every voice", async () => {
  const view = await render(<Amount size="row">1’240.50</Amount>);

  expect(StyleSheet.flatten(view.getByText("1’240.50").props.style)).toEqual(
    expect.objectContaining({
      ...TABULAR_DIGITS,
      color: MD3LightTheme.colors.onSurface,
    }),
  );
});

it("keeps a hero on one line that shrinks instead of wrapping", async () => {
  const view = await render(<Amount size="hero">1’240’000.00</Amount>);
  const hero = view.getByText("1’240’000.00");

  expect(hero.props.numberOfLines).toBe(1);
  expect(hero.props.adjustsFontSizeToFit).toBe(true);
  expect(hero.props.minimumFontScale).toBe(0.6);
});

it.each([
  { fontScale: 1, shrinks: false },
  { fontScale: 1.3, shrinks: true },
])(
  "shrinks a row amount rather than break its number, in enlarged text only ($fontScale)",
  async ({ fontScale, shrinks }) => {
    mockFontScale = fontScale;
    const view = await render(
      <>
        <Amount size="row">+1’234.50 CHF</Amount>
        <Amount size="meta" numberOfLines={1}>
          ≈ 987.65 EUR
        </Amount>
      </>,
    );
    const { props } = view.getByText("+1’234.50 CHF");

    expect(props.numberOfLines).toBe(shrinks ? 1 : undefined);
    expect(props.adjustsFontSizeToFit).toBe(shrinks);
    expect(
      view.getByText("≈ 987.65 EUR").props.adjustsFontSizeToFit,
    ).toBeFalsy();
  },
);

it("lets a row wrap as told and colours a tone from the financial palette", async () => {
  mockFontScale = 2;
  const view = await render(
    <Amount size="row" tone="overBudget" numberOfLines={2}>
      -40.00
    </Amount>,
  );
  const amount = view.getByText("-40.00");

  expect(amount.props.numberOfLines).toBe(2);
  expect(amount.props.adjustsFontSizeToFit).toBeFalsy();
  expect(StyleSheet.flatten(amount.props.style).color).not.toBe(
    MD3LightTheme.colors.onSurface,
  );
});

it("draws a row amount in Poppins Bold 16 and a meta amount in Poppins Bold 14", async () => {
  const view = await render(
    <>
      <Amount size="row">84.30</Amount>
      <Amount size="meta">79 %</Amount>
    </>,
  );

  expect(StyleSheet.flatten(view.getByText("84.30").props.style)).toEqual(
    expect.objectContaining({ fontFamily: "Poppins-Bold", fontSize: 16 }),
  );
  expect(StyleSheet.flatten(view.getByText("79 %").props.style)).toEqual(
    expect.objectContaining({ fontFamily: "Poppins-Bold", fontSize: 14 }),
  );
});

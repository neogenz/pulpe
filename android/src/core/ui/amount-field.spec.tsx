import { fireEvent, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet, TextInput } from "react-native";
import { PaperProvider } from "react-native-paper";

import { i18n, translate } from "@/core/i18n/i18n";

import {
  AmountField,
  amountFieldAccessibilityLabel,
  heroFigureSize,
} from "./amount-field";
import { BRAND_TYPE, V2_COLORS } from "./theme";

let mockFontScale = 2;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    fontScale: mockFontScale,
    height: 800,
    scale: 3,
    width: 360,
  }),
}));

it.each([
  ["fr", "Montant, en Franc suisse", "Montant, en Euro"],
  ["en", "Montant, in Swiss franc", "Montant, in Euro"],
  ["de", "Montant, in Schweizer Franken", "Montant, in Euro"],
  ["it", "Montant, in Franco svizzero", "Montant, in Euro"],
])("localizes real currencies for TalkBack in %s", (locale, chf, eur) => {
  i18n.locale = locale;
  expect(amountFieldAccessibilityLabel(translate, "Montant", "CHF")).toBe(chf);
  expect(amountFieldAccessibilityLabel(translate, "Montant", "EUR")).toBe(eur);
});

/** The text a hero figure shows, whatever the sizes it is split in. */
function figureText(node: unknown): string {
  if (typeof node === "string") return node.replace("\u200b", "");
  if (Array.isArray(node)) return node.map(figureText).join("");
  if (node !== null && typeof node === "object" && "props" in node) {
    return figureText(
      (node as { props: { children?: unknown } }).props.children,
    );
  }
  return "";
}

describe("the amount without a frame", () => {
  const renderField = async (
    props: Partial<ComponentProps<typeof AmountField>> = {},
  ) => {
    const onChange = jest.fn();
    const view = await render(
      <PaperProvider>
        <AmountField
          label="Montant"
          amount={null}
          currency="CHF"
          onChange={onChange}
          {...props}
        />
      </PaperProvider>,
    );
    return { onChange, view };
  };

  beforeEach(() => {
    mockFontScale = 2;
    i18n.locale = "fr";
  });

  it("keeps the decimal point while it is typed, digit by digit", async () => {
    const { onChange, view } = await renderField({ variant: "hero" });
    const field = view.getByLabelText(/^Montant, /);

    for (const typed of ["1", "12", "12.", "12.5", "12.50"]) {
      await fireEvent.changeText(field, typed);
      expect(figureText(field.props.children)).toBe(typed);
    }
    expect(onChange.mock.calls.map(([amount]) => amount)).toEqual([
      1, 12, 12, 12.5, 12.5,
    ]);

    await fireEvent.changeText(field, "12.505");
    expect(figureText(field.props.children)).toBe("12.50");
  });

  it("draws no frame around the big figure and greys the empty zero", async () => {
    const { view } = await renderField({ variant: "hero" });
    const field = view.getByTestId("amount-field-hero");

    expect(StyleSheet.flatten(field.props.style).borderWidth).toBeUndefined();
    // The zero is a text on the currency's line: a native hint sits lower.
    expect(field.props.placeholder).toBeUndefined();
    const zero = view.getByTestId("amount-field-probe", {
      includeHiddenElements: true,
    });
    expect(zero).toHaveTextContent("0");
    expect(StyleSheet.flatten(zero.props.style).color).toBe(
      V2_COLORS.light.ink3,
    );
    expect(field.props.keyboardType).toBe("decimal-pad");
    expect(view.queryByText("CHF")).toBeTruthy();
  });

  it("opens the keyboard from the currency too, not only from the figure", async () => {
    const focus = jest
      .spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus")
      .mockImplementation(() => undefined);
    const { view } = await renderField({ variant: "hero" });

    await fireEvent.press(view.getByText("CHF"));

    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
  });

  it("shows the refusal once the figure was typed in or left, not before", async () => {
    const { view } = await renderField({
      variant: "hero",
      error: "Saisis un montant",
    });
    const field = view.getByTestId("amount-field-hero");
    expect(view.queryByText("Saisis un montant")).toBeNull();

    await fireEvent(field, "blur");
    expect(view.getByText("Saisis un montant")).toBeTruthy();
  });

  it("keeps its measuring copy off screen, not in a transparent colour", async () => {
    const { view } = await renderField({ variant: "hero" });
    await fireEvent.changeText(view.getByTestId("amount-field-hero"), "45");
    const probe = StyleSheet.flatten(
      view.getByTestId("amount-field-probe", { includeHiddenElements: true })
        .props.style,
    );

    expect(probe.left).toBeLessThan(0);
    expect(probe.color).toBeUndefined();
  });

  it("groups the thousands of an inline row as it is typed", async () => {
    const { view } = await renderField({ variant: "inline", label: "Loyer" });
    const field = view.getByLabelText(/^Loyer, /);
    await fireEvent.changeText(field, "1850");

    expect(field.props.value).toBe("1\u2019850");
  });

  it.each([".", ","])(
    "draws the cents typed after « %s » smaller than the francs, on the same line",
    async (separator) => {
      const { view } = await renderField({ variant: "hero" });
      const field = view.getByTestId("amount-field-hero");
      await fireEvent.changeText(field, `18${separator}60`);

      const [francs, cents] = field.props.children.props.children as [
        string,
        { props: { style: { fontSize: number }; children: string } },
      ];
      expect(francs).toBe("18");
      expect(cents.props.children).toBe(`${separator}60`);
      expect(cents.props.style.fontSize).toBeLessThan(
        StyleSheet.flatten(field.props.style).fontSize,
      );
    },
  );

  it("holds the refusal back while a decimal under one is on its way", async () => {
    const { view } = await renderField({
      variant: "hero",
      error: "Saisis un montant",
    });
    const field = view.getByTestId("amount-field-hero");

    for (const typed of ["0", "0.", "0.5"]) {
      await fireEvent.changeText(field, typed);
      expect(view.queryByText("Saisis un montant")).toBeNull();
    }

    await fireEvent.changeText(field, "12");
    expect(view.getByText("Saisis un montant")).toBeTruthy();
  });

  it("gives a row's figure the room of all its digits, the label wrapping first", async () => {
    mockFontScale = 1.3;
    const { view } = await renderField({ label: "Valeur", amount: 987654.32 });
    const field = StyleSheet.flatten(
      view.getByLabelText(/^Valeur, /).props.style,
    );
    // Nine characters of Poppins SemiBold 17 at 1.3 are 119 dp wide.
    expect(field.minWidth).toBeGreaterThan(119);
    expect(StyleSheet.flatten(view.getByText("Valeur").props.style)).toEqual(
      expect.objectContaining({ flexShrink: 1 }),
    );
  });

  it("puts a row's figure under its label at a large text size", async () => {
    const { view } = await renderField({ label: "Valeur", amount: 987654.32 });

    const label = view.getByText("Valeur");

    expect(label).toHaveStyle({ width: "100%" });
    expect(label.parent).toHaveStyle({ flexWrap: "wrap" });
  });

  it("puts the caption under the figure and the label at the left of a row", async () => {
    const hero = await renderField({ variant: "hero", caption: "par mois" });
    expect(hero.view.getByText("par mois")).toBeTruthy();

    const row = await renderField({ label: "Solde" });
    expect(row.view.getByText("Solde")).toBeTruthy();
    expect(row.view.getByLabelText(/^Solde, /).props.keyboardType).toBe(
      "decimal-pad",
    );
  });
});

describe("the month's size of figure", () => {
  it("is flush left, 60 high, with the cents smaller than the entry's", async () => {
    i18n.locale = "fr";
    const view = await render(
      <PaperProvider>
        <AmountField
          label="Revenu"
          amount={null}
          currency="CHF"
          variant="display"
          onChange={jest.fn()}
        />
      </PaperProvider>,
    );
    const field = view.getByTestId("amount-field-hero");
    await fireEvent.changeText(field, "6200.50");

    expect(StyleSheet.flatten(field.props.style).fontSize).toBe(
      BRAND_TYPE.monthFigure.fontSize,
    );
    const [francs, cents] = field.props.children.props.children as [
      string,
      { props: { style: { fontSize: number }; children: string } },
    ];
    expect(francs).toBe("6’200");
    expect(cents.props.children).toBe(".50");
    expect(cents.props.style.fontSize).toBe(BRAND_TYPE.monthCents.fontSize);
  });
});

it("pulls the digits together in proportion to the figure it draws", async () => {
  const view = await render(
    <PaperProvider>
      <AmountField
        label="Montant"
        amount={1234567.89}
        currency="CHF"
        variant="hero"
        onChange={jest.fn()}
      />
    </PaperProvider>,
  );
  const field = view.getByTestId("amount-field-hero");
  await fireEvent(field.parent?.parent as never, "layout", {
    nativeEvent: { layout: { width: 350 } },
  });

  const { fontSize, letterSpacing } = StyleSheet.flatten(field.props.style);
  const drawn = BRAND_TYPE.entryAmount;
  expect(fontSize).toBeLessThan(drawn.fontSize);
  expect(letterSpacing / fontSize).toBeCloseTo(
    drawn.letterSpacing / drawn.fontSize,
  );
});

describe("heroFigureSize", () => {
  it("keeps the full size while the figure fits, and shrinks a long one", () => {
    expect(heroFigureSize(4, 350, 1)).toBe(BRAND_TYPE.entryAmount.fontSize);
    expect(heroFigureSize(10, 350, 1)).toBeLessThan(
      BRAND_TYPE.entryAmount.fontSize,
    );
    expect(heroFigureSize(10, 350, 1)).toBeGreaterThanOrEqual(28);
  });

  it("shrinks further at a large text size, never under the floor", () => {
    expect(heroFigureSize(8, 350, 1.5)).toBeLessThan(heroFigureSize(8, 350, 1));
    expect(heroFigureSize(30, 200, 2)).toBe(28);
  });

  it("starts from the size it is given", () => {
    expect(heroFigureSize(4, 350, 1, 60)).toBe(60);
    expect(heroFigureSize(9, 350, 1, 60)).toBeLessThan(60);
  });

  it("keeps the full size until the room is measured", () => {
    expect(heroFigureSize(9, 0, 1)).toBe(BRAND_TYPE.entryAmount.fontSize);
  });
});

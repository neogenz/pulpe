import { render } from "@testing-library/react-native";
import { PixelRatio, StyleSheet, Text } from "react-native";

import { HighlightedSentence, TextHighlight } from "./text-highlight";
import { V2_COLORS } from "./theme";

// Jest's PixelRatio reports a font scale of 2: pin the one the boards were measured at.
beforeEach(() => {
  jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(1);
});
afterEach(() => jest.restoreAllMocks());

it("draws the band at 92 % of the text height, in the highlight colour", async () => {
  const view = await render(
    <TextHighlight fontSize={60} lineHeight={72}>
      <Text>1’357</Text>
    </TextHighlight>,
  );

  const band = StyleSheet.flatten(
    view.getByTestId("text-highlight", { includeHiddenElements: true }).props
      .style,
  );
  expect(band.height).toBeCloseTo(55.2);
  expect(band.backgroundColor).toBe(V2_COLORS.light.highlight);
  expect(band.borderTopLeftRadius).toBeGreaterThan(0);
});

it("hides the band from TalkBack and keeps the text", async () => {
  const view = await render(
    <TextHighlight fontSize={60} lineHeight={72}>
      <Text>1’357</Text>
    </TextHighlight>,
  );

  expect(
    view.getByTestId("text-highlight", { includeHiddenElements: true }).props
      .accessibilityElementsHidden,
  ).toBe(true);
  expect(view.getByText("1’357")).toBeOnTheScreen();
});

it("follows the system font size, so the band keeps covering the figure", async () => {
  const fontScale = jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(2);
  try {
    const view = await render(
      <TextHighlight fontSize={60} lineHeight={72}>
        <Text>1’357</Text>
      </TextHighlight>,
    );

    const band = StyleSheet.flatten(
      view.getByTestId("text-highlight", { includeHiddenElements: true }).props
        .style,
    );
    expect(band.height).toBeCloseTo(110.4);
  } finally {
    fontScale.mockRestore();
  }
});

it("stops growing at the largest scale its text follows", async () => {
  const fontScale = jest.spyOn(PixelRatio, "getFontScale").mockReturnValue(2);
  try {
    const view = await render(
      <TextHighlight fontSize={60} lineHeight={72} maxFontScale={1.3}>
        <Text maxFontSizeMultiplier={1.3}>1’357</Text>
      </TextHighlight>,
    );

    const band = StyleSheet.flatten(
      view.getByTestId("text-highlight", { includeHiddenElements: true }).props
        .style,
    );
    expect(band.height).toBeCloseTo(60 * 1.3 * 0.92);
  } finally {
    fontScale.mockRestore();
  }
});

describe("HighlightedSentence", () => {
  const style = { fontSize: 20 };

  it("highlights the tagged piece in the middle of a sentence", async () => {
    const view = await render(
      <HighlightedSentence style={style}>
        {"Tu es <mark>pile sur ton plan</mark>."}
      </HighlightedSentence>,
    );

    const marked = view.getByText("pile sur ton plan");
    expect(StyleSheet.flatten(marked.props.style).backgroundColor).toBe(
      V2_COLORS.light.highlight,
    );
    expect(
      view.getByTestId("highlighted-sentence").props.accessibilityLabel,
    ).toBe("Tu es pile sur ton plan.");
  });

  it("dresses the tagged piece in its own style, over the sentence's", async () => {
    const view = await render(
      <HighlightedSentence style={style} markStyle={{ fontWeight: "700" }}>
        {"<mark>9’400</mark> mis de côté"}
      </HighlightedSentence>,
    );

    const marked = StyleSheet.flatten(view.getByText("9’400").props.style);
    expect(marked.fontWeight).toBe("700");
    expect(marked.backgroundColor).toBe(V2_COLORS.light.highlight);
  });

  it.each([
    ["<mark>Pile</mark> sur ton plan", "Pile", " sur ton plan"],
    ["Tu es pile <mark>sur ton plan</mark>", "sur ton plan", "Tu es pile "],
  ])("handles a tag at the edge: %s", async (sentence, marked, other) => {
    const view = await render(
      <HighlightedSentence style={style}>{sentence}</HighlightedSentence>,
    );

    expect(
      StyleSheet.flatten(view.getByText(marked).props.style).backgroundColor,
    ).toBe(V2_COLORS.light.highlight);
    expect(view.getByTestId("highlighted-sentence")).toHaveTextContent(
      other.trim(),
      { exact: false },
    );
  });

  it("draws a sentence without a tag as plain text", async () => {
    const view = await render(
      <HighlightedSentence style={style}>
        Il te reste plus que prévu.
      </HighlightedSentence>,
    );

    expect(view.getByText("Il te reste plus que prévu.")).toBeOnTheScreen();
    expect(
      view.queryByText("Il te reste", { exact: false })?.props.style,
    ).not.toEqual(
      expect.objectContaining({ backgroundColor: V2_COLORS.light.highlight }),
    );
  });
});

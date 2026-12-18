import { render } from "@testing-library/react-native";
import { PixelRatio, StyleSheet, Text } from "react-native";

import { TextHighlight } from "./text-highlight";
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

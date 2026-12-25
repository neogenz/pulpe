import { render, within } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import { LedgerRow, LedgerSegment } from "./ledger";
import { EMPHASIS } from "./theme";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));

afterEach(() => {
  mockFontScale = 1;
});

// A width that goes missing on a mounted segment makes Android clip its row away.
it.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  "gives a segment both edge widths (first: %s, last: %s)",
  async (isFirst, isLast) => {
    const view = await render(
      <LedgerSegment isFirst={isFirst} isLast={isLast}>
        <Text>Loyer</Text>
      </LedgerSegment>,
    );
    const { props } = view.toJSON() as unknown as { props: { style: object } };

    expect(StyleSheet.flatten(props.style)).toMatchObject({
      borderTopWidth: 0,
      borderBottomWidth: 0,
    });
  },
);

it.each([
  { fontScale: 1, isUnder: false, lines: 1 },
  { fontScale: 1.5, isUnder: true, lines: undefined },
])(
  "puts the amount under the words only where a large text would break both (text size $fontScale)",
  async ({ fontScale, isUnder, lines }) => {
    mockFontScale = fontScale;
    const view = await render(
      <LedgerRow title="Revenus" trailing={<Text>+1’234.50</Text>} />,
    );
    const title = view.getByText("Revenus");
    const words = title.parent;

    expect(within(words!).queryByText("+1’234.50") !== null).toBe(isUnder);
    expect(view.getByText("+1’234.50")).toBeTruthy();
    expect(title.props.numberOfLines).toBe(lines);
  },
);

it("fades the title of an unavailable row, never the line that says what to do", async () => {
  const view = await render(
    <LedgerRow title="Reporter" subtitle="Crée janvier" isUnavailable />,
  );
  const opacity = (text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).opacity;

  expect(opacity("Reporter")).toBe(EMPHASIS.disabled);
  expect(opacity("Crée janvier")).toBeUndefined();
  expect(view.getByText("Reporter")).toBeDisabled();
});

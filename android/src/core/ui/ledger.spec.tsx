import { render } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";

import { LedgerRow, LedgerSegment } from "./ledger";
import { EMPHASIS } from "./theme";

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

it("fades the title of an unavailable row, never the line that says what to do", async () => {
  const view = await render(
    <LedgerRow title="Reporter" subtitle="Crée janvier" isUnavailable />,
  );
  const opacity = (text: string) =>
    StyleSheet.flatten(view.getByText(text).props.style).opacity;

  expect(opacity("Reporter")).toBe(EMPHASIS.disabled);
  expect(opacity("Crée janvier")).toBeUndefined();
});

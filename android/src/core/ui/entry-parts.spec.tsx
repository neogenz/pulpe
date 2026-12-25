import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { DiscControl } from "./disc-control";
import { EntryDisc } from "./entry-disc";
import { EntryError } from "./entry-error";
import {
  ENTRY_COLORS,
  FINANCIAL_COLORS,
  pulpeLightTheme,
  V2_COLORS,
} from "./theme";

const inTheme = (node: React.ReactNode) => (
  <PaperProvider theme={pulpeLightTheme}>{node}</PaperProvider>
);

describe("EntryError", () => {
  it("says what was refused in red, as a polite live region", async () => {
    const view = await render(<EntryError>Code incorrect</EntryError>);
    const line = view.getByText("Code incorrect");

    expect(StyleSheet.flatten(line.props.style).color).toBe(
      FINANCIAL_COLORS.light.destructive,
    );
    expect(
      view.getByLabelText("Code incorrect").props.accessibilityLiveRegion,
    ).toBe("polite");
  });
});

describe("EntryDisc", () => {
  it("is pale green by default and pale ochre when a link went stale", async () => {
    const green = await render(<EntryDisc icon="key-variant" />);
    const ochre = await render(<EntryDisc icon="link-variant" tone="ochre" />);

    const fillOf = (view: typeof green) =>
      StyleSheet.flatten(
        (view.toJSON() as unknown as { props: { style: object } }).props.style,
      );
    expect(fillOf(green)).toMatchObject({
      backgroundColor: V2_COLORS.light.accentWash,
      width: 56,
    });
    expect(fillOf(ochre)).toMatchObject({
      backgroundColor: V2_COLORS.light.overWash,
    });
  });

  it("stays out of the accessibility tree: the title beside it says it", async () => {
    const view = await render(<EntryDisc icon="key-variant" />);

    expect(
      (view.toJSON() as { props: Record<string, unknown> }).props
        .accessibilityElementsHidden,
    ).toBe(true);
  });
});

describe("DiscControl", () => {
  it("presses, with its label for a screen reader", async () => {
    const onPress = jest.fn();
    const view = await render(
      inTheme(
        <DiscControl icon="arrow-left" label="Retour" onPress={onPress} />,
      ),
    );

    await fireEvent.press(view.getByLabelText("Retour"));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("lays a pale white disc on the forest instead of paper", async () => {
    const view = await render(
      inTheme(
        <DiscControl
          icon="arrow-left"
          label="Retour"
          onPress={jest.fn()}
          tone="forest"
        />,
      ),
    );

    expect(JSON.stringify(view.toJSON())).toContain(ENTRY_COLORS.wash);
  });
});

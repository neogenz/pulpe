import { fireEvent, render, within } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { SegmentedPicker } from "./segmented-picker";
import {
  pulpeDarkTheme,
  pulpeLightTheme,
  SPACING,
  TOUCH_TARGET,
  V2_COLORS,
} from "./theme";

let mockFontScale = 1;
let mockScheme: "light" | "dark" = "light";
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: () => mockScheme,
}));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale }),
}));

it("extends each segment's touch area into the track padding", async () => {
  const onValueChange = jest.fn();
  const picker = (value: string) => (
    <SegmentedPicker
      value={value}
      onValueChange={onValueChange}
      buttons={[
        { value: "expense", label: "Dépense" },
        { value: "income", label: "Revenu" },
        { value: "saving", label: "Épargne", disabled: true },
      ]}
    />
  );
  const view = await render(picker("expense"));
  for (const segment of view.getAllByRole("radio")) {
    expect(segment).toHaveStyle({
      minHeight: TOUCH_TARGET - SPACING.sm,
      // Sized from its own label, not an equal share that shrinks the longest.
      flexGrow: 1,
      flexShrink: 1,
    });
    expect(segment.props.hitSlop).toEqual({
      top: SPACING.xs,
      bottom: SPACING.xs,
    });
  }
  await fireEvent.press(
    view.getByRole("radio", { name: "Dépense", checked: true }),
  );
  await fireEvent.press(
    view.getByRole("radio", { name: "Épargne", disabled: true }),
  );
  expect(onValueChange).not.toHaveBeenCalled();
  await fireEvent.press(view.getByRole("radio", { name: "Revenu" }));
  expect(onValueChange).toHaveBeenCalledWith("income");
  await view.rerender(picker("income"));
  expect(
    view.getByRole("radio", { name: "Revenu", checked: true }),
  ).toBeOnTheScreen();
});

it.each(
  [pulpeLightTheme, pulpeDarkTheme].flatMap((theme) =>
    // Android hands its 1.3 text size over as a float, just under 1.3.
    [1, Math.fround(1.3)].map((fontScale) => ({
      theme,
      fontScale,
      dark: theme.dark,
    })),
  ),
)(
  "stacks the segments and lets long labels wrap at large sizes (dark: $dark, scale: $fontScale)",
  async ({ theme, fontScale }) => {
    mockFontScale = fontScale;
    mockScheme = theme.dark ? "dark" : "light";
    const view = await render(
      <PaperProvider theme={theme}>
        <SegmentedPicker
          value="monthly"
          onValueChange={jest.fn()}
          accessibilityLabel="when"
          buttons={[
            { value: "monthly", label: "Monatlich" },
            { value: "once", label: "Einmalig" },
          ]}
        />
      </PaperProvider>,
    );
    expect(view.getByText("Monatlich").props.numberOfLines).toBe(
      fontScale === 1 ? 1 : undefined,
    );
    expect(view.getByLabelText("when")).toHaveStyle({
      flexDirection: fontScale === 1 ? "row" : "column",
    });
    // Stacked segments touch, so none may reach into its neighbour's taps: each holds a full target.
    const segment = view.getByRole("radio", { name: "Einmalig" });
    expect(segment.props.hitSlop).toEqual(
      fontScale === 1 ? { top: SPACING.xs, bottom: SPACING.xs } : undefined,
    );
    if (fontScale !== 1)
      expect(segment).toHaveStyle({ minHeight: TOUCH_TARGET });
    expect(
      view.getByRole("radio", { name: "Monatlich", checked: true }),
    ).toHaveStyle({
      backgroundColor: V2_COLORS[theme.dark ? "dark" : "light"].segmentOn,
    });
  },
);

it("keeps years side by side at a large text size", async () => {
  mockFontScale = Math.fround(1.3);
  const view = await render(
    <SegmentedPicker
      value="2026"
      onValueChange={jest.fn()}
      accessibilityLabel="year"
      buttons={["2026", "2027"].map((year) => ({ value: year, label: year }))}
    />,
  );
  expect(view.getByLabelText("year")).toHaveStyle({ flexDirection: "row" });
});

it("checks the chosen option only, out of the screen reader's reach", async () => {
  mockFontScale = 1;
  const picker = (value: string) => (
    <SegmentedPicker
      value={value}
      onValueChange={jest.fn()}
      buttons={[
        { value: "own", label: "J'ai" },
        { value: "owe", label: "Je dois" },
      ]}
    />
  );
  const checks = (name: string) =>
    within(view.getByRole("radio", { name })).queryAllByTestId(
      "segmented-picker-check",
      { includeHiddenElements: true },
    );
  const view = await render(picker("own"));
  expect(checks("J'ai")).toHaveLength(1);
  expect(checks("Je dois")).toHaveLength(0);
  expect(view.queryByTestId("segmented-picker-check")).toBeNull();

  await view.rerender(picker("owe"));
  expect(checks("J'ai")).toHaveLength(0);
  expect(checks("Je dois")).toHaveLength(1);
});

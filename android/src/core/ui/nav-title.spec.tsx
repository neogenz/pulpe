import { fireEvent, render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { NavTitle } from "./nav-title";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const renderBar = (bar: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={metrics}>{bar}</SafeAreaProvider>);

it("centres a Poppins title with its caption under it", async () => {
  const view = await renderBar(
    <NavTitle title="Novembre" caption="25 oct. au 24 nov." />,
  );

  expect(view.getByRole("header", { name: "Novembre" })).toBeOnTheScreen();
  expect(view.getByText("25 oct. au 24 nov.")).toBeOnTheScreen();
  expect(StyleSheet.flatten(view.getByText("Novembre").props.style)).toEqual(
    expect.objectContaining({ fontFamily: "Poppins-SemiBold", fontSize: 17 }),
  );
});

it("goes back through the Material arrow", async () => {
  const onBack = jest.fn();
  const view = await renderBar(<NavTitle title="Novembre" onBack={onBack} />);

  await fireEvent.press(view.getByLabelText("Go back"));

  expect(onBack).toHaveBeenCalledTimes(1);
});

it("has no arrow on a screen that cannot go back", async () => {
  const view = await renderBar(<NavTitle title="Novembre" />);

  expect(view.queryByLabelText("Go back")).toBeNull();
});

it("stops growing before the bar, whose height is fixed, cuts its caption", async () => {
  const view = await renderBar(
    <NavTitle title="Novembre" caption="25 oct. au 24 nov." />,
  );

  for (const text of ["Novembre", "25 oct. au 24 nov."]) {
    expect(view.getByText(text).props.maxFontSizeMultiplier).toBe(1.3);
  }
});

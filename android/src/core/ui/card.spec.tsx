import { render, renderHook } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { StyleSheet } from "react-native";
import { MD3LightTheme, Text } from "react-native-paper";

import { Card } from "./card";
import { useCardSurface } from "./scheme-colors";
import { RADIUS, V2_COLORS } from "./theme";

it("draws every card at the app radius, not Paper's 3 × roundness", async () => {
  const view = await render(
    <Card>
      <Card.Content>
        <Text>Loyer</Text>
      </Card.Content>
    </Card>,
  );

  expect(view.getByText("Loyer")).toBeTruthy();
  expect(view.getByTestId("card-container")).toHaveStyle({
    borderRadius: RADIUS.card,
    backgroundColor: MD3LightTheme.colors.surface,
    borderWidth: 0,
  });
});

it("keeps the radius under a layout style", async () => {
  const view = await render(
    <Card style={{ marginTop: 8 }}>
      <Card.Content>
        <Text>Loyer</Text>
      </Card.Content>
    </Card>,
  );

  expect(
    StyleSheet.flatten(view.getByTestId("card-container").props.style),
  ).toEqual(
    expect.objectContaining({ borderRadius: RADIUS.card, marginTop: 8 }),
  );
});

// A width that goes missing on a mounted card makes Android clip all its rows.
it("rims a card on the dark page only, and keeps a zero width on a light one", async () => {
  const scheme = jest.spyOn(ReactNative, "useColorScheme");
  const surfaceIn = async (mode: "light" | "dark") => {
    scheme.mockReturnValue(mode);
    const { result } = await renderHook(() => useCardSurface());
    return StyleSheet.flatten(result.current);
  };

  expect((await surfaceIn("light")).borderWidth).toBe(0);
  expect(await surfaceIn("dark")).toMatchObject({
    borderWidth: 0.5,
    borderColor: V2_COLORS.dark.cardRim,
  });
  scheme.mockRestore();
});

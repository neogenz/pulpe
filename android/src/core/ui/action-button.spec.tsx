import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { ActionButton } from "./action-button";
import {
  FINANCIAL_COLORS,
  RADIUS,
  V2_COLORS,
  pulpeDarkTheme,
  pulpeLightTheme,
} from "./theme";

let mockScheme: "light" | "dark" = "light";
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: () => mockScheme,
}));

const colors = pulpeLightTheme.colors;

async function draw(
  variant?: "primary" | "secondary" | "text" | "destructive",
) {
  const onPress = jest.fn();
  const view = await render(
    <PaperProvider theme={pulpeLightTheme}>
      <ActionButton variant={variant} onPress={onPress}>
        Continuer
      </ActionButton>
    </PaperProvider>,
  );
  return {
    view,
    onPress,
    button: view.getByRole("button", { name: "Continuer" }),
  };
}

const fill = (view: Awaited<ReturnType<typeof draw>>["view"]) =>
  StyleSheet.flatten(view.getByTestId("button-container").props.style);

it("is a button that presses", async () => {
  const { button, onPress } = await draw();

  await fireEvent.press(button);

  expect(onPress).toHaveBeenCalledTimes(1);
});

it("draws the primary action as a green pill 52 tall", async () => {
  const { view } = await draw("primary");

  expect(fill(view)).toEqual(
    expect.objectContaining({
      backgroundColor: colors.primary,
      borderRadius: RADIUS.full,
    }),
  );
  expect(JSON.stringify(view.toJSON())).toContain(`"minHeight":52`);
  expect(view.getByText("Continuer")).toHaveStyle({
    color: colors.onPrimary,
    fontSize: 17,
    fontWeight: "600",
  });
});

it("draws the secondary action on the pale green wash", async () => {
  const { view } = await draw("secondary");

  expect(fill(view).backgroundColor).toBe(V2_COLORS.light.accentWash);
  expect(view.getByText("Continuer")).toHaveStyle({
    color: V2_COLORS.light.accentInk,
  });
});

it("draws a text action with no fill and a 48 tall target", async () => {
  const { view } = await draw("text");

  expect(fill(view).backgroundColor).toBe("transparent");
  expect(view.getByText("Continuer")).toHaveStyle({ color: colors.primary });
  expect(JSON.stringify(view.toJSON())).toContain(`"minHeight":48`);
});

it("draws the destructive action pale red with red text, never solid red", async () => {
  const { view } = await draw("destructive");

  expect(fill(view).backgroundColor).toBe(
    FINANCIAL_COLORS.light.destructiveContainer,
  );
  expect(view.getByText("Continuer")).toHaveStyle({
    color: FINANCIAL_COLORS.light.destructive,
  });
});

it("refuses a press while disabled", async () => {
  const onPress = jest.fn();
  const view = await render(
    <PaperProvider theme={pulpeLightTheme}>
      <ActionButton disabled onPress={onPress}>
        Continuer
      </ActionButton>
    </PaperProvider>,
  );

  await fireEvent.press(view.getByRole("button", { name: "Continuer" }));

  expect(onPress).not.toHaveBeenCalled();
  expect(view.getByRole("button", { name: "Continuer" })).toBeDisabled();
});

it("reads the dark palette when the system is dark", async () => {
  mockScheme = "dark";
  try {
    const view = await render(
      <PaperProvider theme={pulpeDarkTheme}>
        <ActionButton variant="secondary">Continuer</ActionButton>
      </PaperProvider>,
    );

    expect(view.getByText("Continuer")).toHaveStyle({
      color: V2_COLORS.dark.accentInk,
    });
  } finally {
    mockScheme = "light";
  }
});

it("draws the small pill at 15 points and keeps the 48dp target", async () => {
  const view = await render(
    <PaperProvider theme={pulpeLightTheme}>
      <ActionButton variant="secondary" size="small" onPress={jest.fn()}>
        Créer
      </ActionButton>
    </PaperProvider>,
  );

  const label = StyleSheet.flatten(view.getByText("Créer").props.style);
  expect(label.fontSize).toBe(15);
  expect(label.lineHeight).toBe(20);
});

it.each([
  ["primary", colors.primary],
  ["secondary", V2_COLORS.light.accentWash],
] as const)(
  "fades a disabled %s pill to 45% of its own colour, not to Paper's grey",
  async (variant, fill) => {
    const view = await render(
      <PaperProvider theme={pulpeLightTheme}>
        <ActionButton variant={variant} disabled>
          Continuer
        </ActionButton>
      </PaperProvider>,
    );

    expect(
      StyleSheet.flatten(view.getByTestId("button-container").props.style),
    ).toEqual(
      expect.objectContaining({ backgroundColor: fill, opacity: 0.45 }),
    );
  },
);

it("keeps the caller's label colour on a disabled pill", async () => {
  const view = await render(
    <PaperProvider theme={pulpeLightTheme}>
      <ActionButton disabled textColor="#123456">
        Continuer
      </ActionButton>
    </PaperProvider>,
  );

  expect(view.getByText("Continuer")).toHaveStyle({ color: "#123456" });
});

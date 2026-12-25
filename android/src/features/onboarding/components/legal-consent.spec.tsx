import { fireEvent, render } from "@testing-library/react-native";
import { Linking, StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { APP_URLS } from "@/core/ui/app-urls";
import { ENTRY_COLORS, pulpeLightTheme } from "@/core/ui/theme";

import { LegalConsent } from "./legal-consent";

const SENTENCE =
  "En créant ton compte, tu acceptes nos <terms>conditions</terms> et notre <privacy>charte</privacy>.";

const draw = (tone?: "paper" | "forest") =>
  render(
    <PaperProvider theme={pulpeLightTheme}>
      <LegalConsent text={SENTENCE} tone={tone} />
    </PaperProvider>,
  );

it("opens each underlined piece on its own page", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  const view = await draw();

  await fireEvent.press(view.getByText("conditions"));
  await fireEvent.press(view.getByText("charte"));

  expect(open).toHaveBeenNthCalledWith(1, APP_URLS.terms);
  expect(open).toHaveBeenNthCalledWith(2, APP_URLS.privacy);
  expect(
    StyleSheet.flatten(view.getByText("charte").props.style),
  ).toMatchObject({ textDecorationLine: "underline" });
  open.mockRestore();
});

it("reads the sentence without its tags, and white on the forest", async () => {
  const view = await draw("forest");

  expect(
    view.getByLabelText(
      "En créant ton compte, tu acceptes nos conditions et notre charte.",
    ),
  ).toBeOnTheScreen();
  expect(StyleSheet.flatten(view.getByText("charte").props.style).color).toBe(
    ENTRY_COLORS.ink,
  );
});

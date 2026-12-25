import { fireEvent, render } from "@testing-library/react-native";
import { MD3LightTheme, PaperProvider } from "react-native-paper";

import { NotificationPrimeSheet } from "./notification-prime-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

function renderSheet(isVisible = true) {
  const onEnable = jest.fn();
  const onDismiss = jest.fn();
  const view = render(
    <PaperProvider theme={MD3LightTheme}>
      <NotificationPrimeSheet
        isVisible={isVisible}
        onEnable={onEnable}
        onDismiss={onDismiss}
      />
    </PaperProvider>,
  );
  return { view, onEnable, onDismiss };
}

it("asks in one title and one sentence, with a way to say later", async () => {
  const { view } = renderSheet();

  expect(
    (await view).getByRole("header", { name: "home.reminderPrime.title" }),
  ).toBeOnTheScreen();
  expect((await view).getByText("home.reminderPrime.body")).toBeOnTheScreen();
});

it("enables from the primary button and dismisses from « plus tard »", async () => {
  const { view, onEnable, onDismiss } = renderSheet();
  const rendered = await view;

  await fireEvent.press(rendered.getByText("home.reminderPrime.enable"));
  await fireEvent.press(rendered.getByText("home.reminderPrime.later"));

  expect(onEnable).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("shows nothing while it is closed", async () => {
  const { view } = renderSheet(false);

  expect((await view).queryByText("home.reminderPrime.title")).toBeNull();
});

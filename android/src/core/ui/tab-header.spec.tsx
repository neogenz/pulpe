import { fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import { IconButton } from "react-native-paper";

import { TabHeader } from "./tab-header";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

it("puts the eye and the account in the bar and the title in the content", async () => {
  const push = jest.spyOn(router, "push").mockImplementation(() => undefined);
  const view = await render(<TabHeader title="Budgets" />);

  expect(view.getByRole("header", { name: "Budgets" })).toBeTruthy();
  expect(view.getByTestId("home-amounts-toggle")).toBeTruthy();
  await fireEvent.press(view.getByTestId("home-account"));
  expect(push).toHaveBeenCalledWith("/settings");
});

it("keeps only the title and its own actions on a tab without an account", async () => {
  const view = await render(
    <TabHeader
      title="Patrimoine"
      hasAccount={false}
      hasAmounts={false}
      trailing={<IconButton icon="plus" accessibilityLabel="Ajouter" />}
    />,
  );

  expect(view.getByRole("header", { name: "Patrimoine" })).toBeTruthy();
  expect(view.getByLabelText("Ajouter")).toBeTruthy();
  expect(view.queryByTestId("home-account")).toBeNull();
  expect(view.queryByTestId("home-amounts-toggle")).toBeNull();
});

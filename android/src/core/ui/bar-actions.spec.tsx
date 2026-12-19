import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { AccountAction, AmountsToggleAction } from "./bar-actions";
import { useAmountVisibility } from "./amount-visibility";
import { TOUCH_TARGET } from "./theme";

const mockSession = { user: null as unknown };
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select(mockSession),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const wrap = (node: React.ReactElement) =>
  render(<PaperProvider>{node}</PaperProvider>);

beforeEach(() => {
  useAmountVisibility.setState({ areAmountsHidden: false });
  mockSession.user = null;
});

it("flips the amounts from the bar and says what the next press does", async () => {
  const view = await wrap(<AmountsToggleAction />);

  expect(view.getByLabelText("home.hero.hideAmounts")).toBeTruthy();
  await fireEvent.press(view.getByTestId("home-amounts-toggle"));

  expect(useAmountVisibility.getState().areAmountsHidden).toBe(true);
  expect(view.getByLabelText("home.hero.showAmounts")).toBeTruthy();
});

it("holds the eye's touch area to Material's 48 around its 40 disc", async () => {
  const view = await wrap(<AmountsToggleAction />);

  const slop = view.getByTestId("home-amounts-toggle").props.hitSlop;
  expect(40 + slop.left + slop.right).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(40 + slop.top + slop.bottom).toBeGreaterThanOrEqual(TOUCH_TARGET);
});

it("shows the initial of the first name in the account disc", async () => {
  const onPress = jest.fn();
  mockSession.user = { user_metadata: { firstName: "maxime dupont" } };
  const view = await wrap(<AccountAction onPress={onPress} />);

  expect(view.getByText("M")).toBeTruthy();
  await fireEvent.press(view.getByTestId("home-account"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("falls back to the account icon when the session has no name", async () => {
  const view = await wrap(<AccountAction onPress={jest.fn()} />);

  expect(view.getByLabelText("home.accountAccessibility")).toBeTruthy();
  expect(view.queryByText("M")).toBeNull();
});

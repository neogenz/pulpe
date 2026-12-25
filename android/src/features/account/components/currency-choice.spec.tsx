import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { CurrencyChoice } from "./currency-choice";

const mockMutate = jest.fn();
const onNotice = jest.fn();

jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { currency: "CHF", showCurrencySelector: false },
  }),
}));
jest.mock("@/features/account/account-queries", () => ({
  useUpdateUserSettings: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock("@/core/observability/product-events", () => ({
  captureCurrencyChanged: jest.fn(),
  captureCurrencySelectorToggled: jest.fn(),
}));

function renderChoice() {
  return render(
    <PaperProvider>
      <CurrencyChoice onNotice={onNotice} />
    </PaperProvider>,
  );
}

beforeEach(() => {
  mockMutate.mockReset();
  onNotice.mockClear();
});

it("asks before switching the display currency, and keeps it on cancel", async () => {
  const view = await renderChoice();

  await fireEvent.press(view.getByText("EUR · Euro"));
  expect(view.getByText("Show your amounts in EUR?")).toBeTruthy();
  expect(mockMutate).not.toHaveBeenCalled();

  await fireEvent.press(view.getByText("Keep CHF"));
  expect(mockMutate).not.toHaveBeenCalled();
});

it("saves the currency once the alert is confirmed", async () => {
  const view = await renderChoice();

  await fireEvent.press(view.getByText("EUR · Euro"));
  await fireEvent.press(view.getByText("Show in EUR"));

  expect(mockMutate).toHaveBeenCalledWith(
    { currency: "EUR" },
    expect.any(Object),
  );
});

it("saves the currency field switch at once", async () => {
  const view = await renderChoice();

  await fireEvent(
    view.getByLabelText("Enter in another currency"),
    "valueChange",
    true,
  );

  expect(mockMutate).toHaveBeenCalledWith(
    { showCurrencySelector: true },
    expect.any(Object),
  );
});

it("says so when neither choice could be saved", async () => {
  mockMutate.mockImplementation((_change, { onError }) => onError());
  const view = await renderChoice();

  await fireEvent.press(view.getByText("EUR · Euro"));
  await fireEvent.press(view.getByText("Show in EUR"));
  await fireEvent(
    view.getByLabelText("Enter in another currency"),
    "valueChange",
    true,
  );

  const failure = "The currency could not be saved.";
  expect(onNotice.mock.calls).toEqual([[failure], [failure]]);
});

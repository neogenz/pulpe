import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import CurrencyScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/currency";
import { formatCurrency } from "@/core/ui/amount-format";

const mockRefetch = jest.fn();
const mockRate = {
  data: undefined as
    | { base: string; target: string; rate: number; date: string }
    | undefined,
  isFetching: false,
  isError: false,
  refetch: mockRefetch,
};
let mockCurrency = "CHF";
const mockUseRate = jest.fn((_from: string, _to: string) => mockRate);

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("@/core/ui/screen-app-bar", () => ({ ScreenAppBar: () => null }));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({ data: { currency: mockCurrency } }),
}));
jest.mock("@/features/account/currency-queries", () => ({
  useCurrencyRate: (from: string, to: string) => mockUseRate(from, to),
}));

const translate = (key: string, options?: Record<string, unknown>): string =>
  jest.requireActual("@/core/i18n/i18n").translateForLocale("fr", key, options);

async function open() {
  return render(
    <PaperProvider>
      <CurrencyScreen />
    </PaperProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCurrency = "CHF";
  mockRate.data = {
    base: "CHF",
    target: "EUR",
    rate: 1.05,
    date: "2026-11-03",
  };
  mockRate.isFetching = false;
  mockRate.isError = false;
});

it.each([
  ["CHF", "EUR"],
  ["EUR", "CHF"],
])("converts what is typed from %s into %s", async (from, to) => {
  mockCurrency = from;
  const view = await open();

  await fireEvent.changeText(
    view.getByLabelText(
      translate("settings.currency.converter.input", { currency: from }),
    ),
    "100",
  );

  expect(mockUseRate).toHaveBeenLastCalledWith(from, to);
  expect(
    view.getByLabelText(
      translate("settings.currency.converter.output", { currency: to }),
    ).props.value,
  ).toBe(formatCurrency(105, to as "CHF" | "EUR"));
  expect(view.getByText(/1\.0500/)).toBeTruthy();
});

it("shows no converted amount and says it is loading until the rate is there", async () => {
  mockRate.data = undefined;
  mockRate.isFetching = true;
  const view = await open();

  await fireEvent.changeText(
    view.getByLabelText(
      translate("settings.currency.converter.input", { currency: "CHF" }),
    ),
    "100",
  );

  expect(
    view.getByLabelText(
      translate("settings.currency.converter.output", { currency: "EUR" }),
    ).props.value,
  ).toBe("");
  expect(
    view.getByText(translate("settings.currency.converter.loading")),
  ).toBeTruthy();
});

it("says the rate could not be fetched and retries on request", async () => {
  mockRate.data = undefined;
  mockRate.isError = true;
  const view = await open();

  expect(
    view.getByText(translate("settings.currency.converter.failed")),
  ).toBeTruthy();
  await fireEvent.press(
    view.getByText(translate("settings.currency.converter.retry")),
  );

  expect(mockRefetch).toHaveBeenCalledTimes(1);
});

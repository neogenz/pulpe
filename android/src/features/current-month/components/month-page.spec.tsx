import { fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { PaperProvider } from "react-native-paper";

import { MonthPage } from "./month-page";

let mockMonth: Record<string, unknown>;
jest.mock("../current-month-queries", () => ({
  useCurrentMonth: () => mockMonth,
}));
jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@/core/ui/nav-title", () => ({ NavTitle: () => null }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const refresh = jest.fn();
const open = (month: Record<string, unknown>) => {
  mockMonth = {
    budgetId: null,
    details: null,
    viewModel: null,
    refresh,
    ...month,
  };
  return render(
    <PaperProvider>
      <MonthPage title="À pointer">
        {({ budgetId }) => <Text>{budgetId}</Text>}
      </MonthPage>
    </PaperProvider>,
  );
};

beforeEach(() => jest.clearAllMocks());

it("offers to read the month again when it could not be read", async () => {
  const view = await open({ status: "failed" });

  await fireEvent.press(view.getByText("common.retry"));

  expect(refresh).toHaveBeenCalledTimes(1);
  expect(router.back).not.toHaveBeenCalled();
});

it("goes back once the month has no budget any more", async () => {
  await open({ status: "empty" });

  expect(router.back).toHaveBeenCalledTimes(1);
});

it("hands its page the month it read", async () => {
  const view = await open({
    status: "ready",
    budgetId: "b1",
    details: { budget: { month: 12, year: 2026 } },
    viewModel: {},
    currency: "CHF",
    payDayOfMonth: null,
  });

  expect(view.getByText("b1")).toBeTruthy();
});

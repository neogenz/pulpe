import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { PaperProvider } from "react-native-paper";

import PreferencesScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/preferences";
import { captureEvent } from "@/core/observability/analytics-client";

const mockRequestPermission = jest.fn();
const mockSchedule = jest.fn(async (_input: unknown) => undefined);
const mockCancel = jest.fn(async () => undefined);
const mockWriteEnabled = jest.fn();
const mockScheduleMonthly = jest.fn(async (_day: number) => undefined);
const mockCancelMonthly = jest.fn(async () => undefined);
const mockWriteMonthly = jest.fn();
const details = { budget: { month: 11, year: 2026 } };

jest.mock("@/features/account/components/currency-choice", () => {
  const { View } = jest.requireActual("react-native");
  return { CurrencyChoice: () => <View testID="currency-choice" /> };
});
jest.mock("@/features/account/components/pay-day-sheet", () => ({
  PayDaySheet: () => null,
}));
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@/core/observability/analytics-client", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/ui/screen-app-bar", () => ({
  ScreenAppBar: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/core/ui/pull-to-refresh", () => ({
  usePullToRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { currency: "CHF", payDayOfMonth: 25 },
    refetch: jest.fn(),
  }),
}));
jest.mock("@/features/current-month/current-month-queries", () => ({
  useCurrentMonth: () => ({ details }),
}));
jest.mock("@/core/notifications/scheduler", () => ({
  cancelMonthlyReminder: () => mockCancelMonthly(),
  scheduleMonthlyReminder: (day: number) => mockScheduleMonthly(day),
  requestReminderPermission: () => mockRequestPermission(),
  scheduleWeeklyRecaps: (input: unknown) => mockSchedule(input),
  cancelWeeklyRecaps: () => mockCancel(),
}));
jest.mock("@/core/notifications/reminder-flags", () => ({
  readRemindersEnabled: () => false,
  readWeeklyRecapEnabled: () => false,
  writeRemindersEnabled: (isEnabled: boolean) => mockWriteMonthly(isEnabled),
  writeWeeklyRecapEnabled: (isEnabled: boolean) => mockWriteEnabled(isEnabled),
}));

jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => false,
}));
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  useNetWorth: () => ({ data: undefined }),
}));

beforeEach(() => jest.clearAllMocks());

const isOn = (view: Awaited<ReturnType<typeof render>>, label: string) =>
  view.getByLabelText(label).props.on;

it("offers the currency, and the language on its own page", async () => {
  const view = await render(
    <PaperProvider>
      <PreferencesScreen />
    </PaperProvider>,
  );

  expect(view.getByTestId("currency-choice")).toBeTruthy();
  expect(view.getByText("Français")).toBeTruthy();
  await fireEvent.press(view.getByTestId("settings-language"));
  expect(router.push).toHaveBeenCalledWith("/settings/language");
});

async function toggleRecap() {
  const view = await render(
    <PaperProvider>
      <PreferencesScreen />
    </PaperProvider>,
  );
  await fireEvent(
    view.getByLabelText("settings.preferences.weeklyRecap.title"),
    "valueChange",
    true,
  );
  return view;
}

it("arms the Monday recap from the month on screen once the permission is granted", async () => {
  mockRequestPermission.mockResolvedValue(true);

  await toggleRecap();

  await waitFor(() =>
    expect(mockSchedule).toHaveBeenCalledWith({
      details,
      payDayOfMonth: 25,
      currency: "CHF",
    }),
  );
  expect(mockWriteEnabled).toHaveBeenCalledWith(true);
  expect(captureEvent).toHaveBeenCalledWith("reminder_toggled", {
    enabled: true,
    reminder: "weekly_recap",
  });
});

it("flips back and schedules nothing when the permission is refused", async () => {
  mockRequestPermission.mockResolvedValue(false);

  const view = await toggleRecap();

  await waitFor(() =>
    expect(
      view.getByText("settings.preferences.reminderPermissionBlocked"),
    ).toBeTruthy(),
  );
  expect(mockSchedule).not.toHaveBeenCalled();
  expect(mockWriteEnabled).toHaveBeenLastCalledWith(false);
  expect(isOn(view, "settings.preferences.weeklyRecap.title")).toBe(false);
});

async function toggle(label: string, ...values: boolean[]) {
  const view = await render(
    <PaperProvider>
      <PreferencesScreen />
    </PaperProvider>,
  );
  for (const value of values) {
    await fireEvent(view.getByLabelText(label), "valueChange", value);
  }
  return view;
}

const MONTHLY = "settings.preferences.reminderTitle";

it("schedules the monthly reminder on pay day, and cancels it when switched off", async () => {
  mockRequestPermission.mockResolvedValue(true);

  await toggle(MONTHLY, true, false);

  expect(mockScheduleMonthly).toHaveBeenCalledWith(25);
  expect(mockCancelMonthly).toHaveBeenCalledTimes(1);
  expect(mockWriteMonthly.mock.calls).toEqual([[true], [false]]);
});

it("does not claim a monthly reminder the system refused", async () => {
  mockRequestPermission.mockResolvedValue(false);

  const view = await toggle(MONTHLY, true);

  expect(
    view.getByText("settings.preferences.reminderPermissionBlocked"),
  ).toBeTruthy();
  expect(mockWriteMonthly).toHaveBeenLastCalledWith(false);
  expect(mockScheduleMonthly).not.toHaveBeenCalled();
  expect(isOn(view, MONTHLY)).toBe(false);
});

it("cancels the Monday recaps when switched off", async () => {
  mockRequestPermission.mockResolvedValue(true);

  await toggle("settings.preferences.weeklyRecap.title", true, false);

  expect(mockCancel).toHaveBeenCalledTimes(1);
  expect(mockWriteEnabled).toHaveBeenLastCalledWith(false);
});

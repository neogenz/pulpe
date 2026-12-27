import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { LOCALE_METADATA } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import LanguageScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/language";
import { languageWriter } from "@/core/i18n/language-writer";
import { setLocale } from "@/core/i18n/locale-store";
import { scheduleMonthlyReminder } from "@/core/notifications/scheduler";
import { cacheUserSettings } from "@/core/user-settings/user-settings-queries";

const mockUpdate = jest.fn();
let mockRemindersEnabled = true;

jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
jest.mock("@/core/i18n/locale-store", () => ({
  setLocale: jest.fn(),
  setLocaleWritePending: jest.fn(),
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/ui/screen-app-bar", () => ({ ScreenAppBar: () => null }));
jest.mock("@/core/user-settings/user-settings-api", () => ({
  updateUserSettings: (patch: unknown) => mockUpdate(patch),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  cacheUserSettings: jest.fn(),
  useUserSettings: () => ({ data: { locale: "fr" } }),
}));
jest.mock("@/core/notifications/reminder-flags", () => ({
  readRemindersEnabled: () => mockRemindersEnabled,
}));
jest.mock("@/core/notifications/scheduler", () => ({
  scheduleMonthlyReminder: jest.fn(),
}));

async function choose(locale: "fr" | "de") {
  const view = await render(
    <PaperProvider>
      <LanguageScreen />
    </PaperProvider>,
  );
  await fireEvent.press(view.getByText(LOCALE_METADATA[locale].nativeName));
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRemindersEnabled = true;
  languageWriter.invalidate();
});

it("saves the chosen language and rewrites the reminder in it", async () => {
  const saved = { locale: "de", payDayOfMonth: 25 };
  mockUpdate.mockResolvedValue(saved);

  await choose("de");

  await waitFor(() => expect(scheduleMonthlyReminder).toHaveBeenCalledWith(25));
  expect(mockUpdate).toHaveBeenCalledWith({ locale: "de" });
  expect(cacheUserSettings).toHaveBeenCalledWith(saved);
});

it("leaves a switched-off reminder off when the language changes", async () => {
  mockRemindersEnabled = false;
  const saved = { locale: "de", payDayOfMonth: 25 };
  mockUpdate.mockResolvedValue(saved);

  await choose("de");

  await waitFor(() => expect(cacheUserSettings).toHaveBeenCalledWith(saved));
  expect(scheduleMonthlyReminder).not.toHaveBeenCalled();
});

it("goes back to the previous language and says so when saving fails", async () => {
  mockUpdate.mockRejectedValue(new Error("offline"));

  const view = await choose("de");

  expect(await view.findByText("settings.language.saveError")).toBeTruthy();
  expect(setLocale).toHaveBeenLastCalledWith("fr");
  expect(cacheUserSettings).not.toHaveBeenCalled();
});

it("writes nothing when the current language is tapped again", async () => {
  await choose("fr");

  expect(mockUpdate).not.toHaveBeenCalled();
});

import { act, renderHook } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";

import { requestReminderPermission } from "./scheduler";
import { useReminderPriming } from "./use-reminder-priming";

let mockPrimed = false;

jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(async () => ({ granted: false })),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => "id"),
  SchedulableTriggerInputTypes: { DATE: "date", MONTHLY: "monthly" },
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({ data: { payDayOfMonth: null } }),
}));
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => false,
}));

jest.mock("./reminder-flags", () => ({
  readRemindersPrimed: () => mockPrimed,
  writeRemindersPrimed: () => {
    mockPrimed = true;
  },
  writeRemindersEnabled: jest.fn(),
}));

/** What Android 13 answers before any question: refused, but still askable. */
const NEVER_ASKED = { granted: false, status: "denied", canAskAgain: true };
const REFUSED = { granted: false, status: "denied", canAskAgain: false };

const answer = (permissions: object) =>
  jest
    .mocked(Notifications.getPermissionsAsync)
    .mockResolvedValue(permissions as never);

beforeEach(() => {
  jest.clearAllMocks();
  mockPrimed = false;
});

async function offer() {
  const { result } = await renderHook(() => useReminderPriming());
  await act(async () => result.current.offer());
  return result;
}

it("offers the reminders to someone the system never asked, once", async () => {
  answer(NEVER_ASKED);

  const first = await offer();
  expect(first.current.isVisible).toBe(true);
  await act(() => first.current.dismiss());

  expect((await offer()).current.isVisible).toBe(false);
});

it("never asks again someone who refused for good", async () => {
  answer(REFUSED);

  expect((await offer()).current.isVisible).toBe(false);
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});

it("never asks again someone who refused once from the preferences", async () => {
  // One refusal leaves Android willing to ask again: only our own record says no.
  answer(NEVER_ASKED);
  await requestReminderPermission();

  expect((await offer()).current.isVisible).toBe(false);
});

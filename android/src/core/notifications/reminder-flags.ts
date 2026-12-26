import { createMMKV } from "react-native-mmkv";

/**
 * Whether reminders were ever offered, by our sheet or by the system's prompt.
 * Its own key rather than a permission read: the system answers the same thing
 * to someone who was never asked and to someone who refused once, and asking
 * again would be nagging.
 */
const PRIMED_KEY = "pulpe-reminders-primed";

/**
 * What the user asked for, which is not what the system grants: a revoked
 * permission must be able to turn the reminder off without the preference
 * forgetting that it was ever wanted.
 */
const ENABLED_KEY = "pulpe-reminders-enabled";

/** Same contract as `ENABLED_KEY`, for the Monday recap. */
const WEEKLY_RECAP_KEY = "pulpe-weekly-recap-enabled";

const storage = createMMKV({ id: "pulpe-notifications" });

export function readRemindersPrimed(): boolean {
  return storage.getBoolean(PRIMED_KEY) === true;
}

export function writeRemindersPrimed(): void {
  storage.set(PRIMED_KEY, true);
}

export function readRemindersEnabled(): boolean {
  return storage.getBoolean(ENABLED_KEY) === true;
}

export function writeRemindersEnabled(isEnabled: boolean): void {
  storage.set(ENABLED_KEY, isEnabled);
}

export function readWeeklyRecapEnabled(): boolean {
  return storage.getBoolean(WEEKLY_RECAP_KEY) === true;
}

export function writeWeeklyRecapEnabled(isEnabled: boolean): void {
  storage.set(WEEKLY_RECAP_KEY, isEnabled);
}

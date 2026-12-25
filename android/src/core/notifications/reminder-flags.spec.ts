import {
  readRemindersEnabled,
  readRemindersPrimed,
  readWeeklyRecapEnabled,
  writeRemindersEnabled,
  writeRemindersPrimed,
  writeWeeklyRecapEnabled,
} from "./reminder-flags";

it("remembers that reminders were offered without switching anything on", () => {
  writeRemindersPrimed();

  expect(readRemindersPrimed()).toBe(true);
  expect(readRemindersEnabled()).toBe(false);
  expect(readWeeklyRecapEnabled()).toBe(false);
});

it("switches the monthly reminder and the Monday recap independently", () => {
  writeRemindersEnabled(true);
  expect(readWeeklyRecapEnabled()).toBe(false);

  writeWeeklyRecapEnabled(true);
  writeRemindersEnabled(false);

  expect(readRemindersEnabled()).toBe(false);
  expect(readWeeklyRecapEnabled()).toBe(true);
});

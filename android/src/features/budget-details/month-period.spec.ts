import { periodNote, periodProgress, periodRange } from "./month-period";

describe("periodProgress", () => {
  it("counts the days left while the period runs", () => {
    // November on a 25th pay day runs 25 Oct → 24 Nov, 31 days.
    const progress = periodProgress(11, 2026, 25, new Date(2026, 9, 25));

    expect(progress.daysLeft).toBe(30);
    expect(progress.startsIn).toBeNull();
    expect(periodProgress(11, 2026, 25, new Date(2026, 10, 3)).daysLeft).toBe(
      21,
    );
  });

  it("counts the days before it starts", () => {
    const progress = periodProgress(12, 2026, null, new Date(2026, 10, 28));

    expect(progress.startsIn).toBe(3);
    expect(progress.daysLeft).toBeNull();
  });

  it("has neither once the period is over", () => {
    const progress = periodProgress(10, 2026, null, new Date(2026, 10, 3));

    expect(progress.daysLeft).toBeNull();
  });
});

describe("periodRange", () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    `${key}:${JSON.stringify(options)}`;
  const format = (date: Date) => String(date.getDate());

  it("names the first and the last day, whatever the date", () => {
    const progress = periodProgress(11, 2026, 25, new Date(2026, 10, 3));

    expect(periodRange(progress, format, t)).toBe(
      'budgets.detail.period.range:{"start":"25","end":"24"}',
    );
  });
});

describe("periodNote", () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    `${key}:${JSON.stringify(options)}`;

  it("counts the days left while the month runs", () => {
    // 3 Nov to the 24th: the board says « pour 21 jours ».
    const progress = periodProgress(11, 2026, 25, new Date(2026, 10, 3));

    expect(periodNote(progress, t)).toBe(
      'budgets.detail.note.remaining:{"count":21}',
    );
  });

  it("counts the days before a month starts", () => {
    const progress = periodProgress(12, 2026, 25, new Date(2026, 10, 3));

    expect(periodNote(progress, t)).toBe(
      'budgets.detail.note.upcoming:{"count":22}',
    );
  });

  it("says nothing of a month that is over, nor on its last day", () => {
    const over = periodProgress(10, 2026, null, new Date(2026, 10, 3));
    const lastDay = periodProgress(11, 2026, 25, new Date(2026, 10, 24));

    expect(periodNote(over, t)).toBeNull();
    expect(periodNote(lastDay, t)).toBeNull();
  });
});

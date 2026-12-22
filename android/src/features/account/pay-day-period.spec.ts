import { payDayPeriodBounds } from "./pay-day-period";

describe("payDayPeriodBounds", () => {
  it("spans the calendar month when the pay day is the 1st", () => {
    expect(payDayPeriodBounds(11, 2026, null, "fr-CH")).toEqual({
      start: "1er nov.",
      end: "30 nov.",
    });
  });

  it("starts in the previous month when the pay day is the 25th", () => {
    expect(payDayPeriodBounds(11, 2026, 25, "fr-CH")).toEqual({
      start: "25 oct.",
      end: "24 nov.",
    });
  });
});

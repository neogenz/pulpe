import {
  countAt,
  INTRO_SAMPLE,
  introTotals,
  primaryAction,
} from "./net-worth-intro";

describe("net-worth intro content", () => {
  it("derives the figures of the story from the sample lines", () => {
    expect(introTotals(INTRO_SAMPLE)).toEqual({
      gross: 10000,
      net: 7000,
      checking: 4000,
      checkingAfter: 3000,
      savings: 1000,
      savingsAfter: 2000,
    });
  });

  it.each([
    [0, true, "next"],
    [1, false, "next"],
    [2, false, "done"],
    [2, true, "add"],
  ] as const)("step %i, empty %s → %s", (step, isEmpty, expected) => {
    expect(primaryAction(step, isEmpty)).toBe(expected);
  });

  it("rolls from the start to the end, eased out, and clamps outside 0…1", () => {
    expect(countAt(0, 10000, 0)).toBe(0);
    expect(countAt(0, 10000, 0.5)).toBe(8750);
    expect(countAt(0, 10000, 1)).toBe(10000);
    expect(countAt(10000, 7000, 2)).toBe(7000);
  });
});

import {
  GUIDE_BEATS,
  GUIDE_SAMPLE,
  GUIDE_SCENES,
  guideAction,
  guideAmounts,
  guideFigures,
} from "./reconcile-guide";

describe("reconcile guide content", () => {
  it("lists the three scenes in order", () => {
    expect(GUIDE_SCENES).toEqual(["same", "gap", "card"]);
  });

  it("tells one story whose totals go 1'000, 900, 800", () => {
    expect(GUIDE_SAMPLE).toEqual({
      start: 1000,
      essence: 100,
      restaurant: 100,
    });
    expect(guideAmounts(GUIDE_SAMPLE)).toEqual({
      afterEssence: 900,
      afterRestaurant: 800,
    });
  });

  it.each([
    ["same", false, { bank: 1000, pulpe: 1000 }],
    ["same", true, { bank: 1000, pulpe: 1000 }],
    ["gap", false, { bank: 900, pulpe: 1000 }],
    ["gap", true, { bank: 900, pulpe: 900 }],
    ["card", false, { bank: 900, pulpe: 800 }],
    ["card", true, { bank: 800, pulpe: 800 }],
  ] as const)("%s scene, settled %s", (scene, isSettled, expected) => {
    expect(guideFigures(scene, isSettled)).toEqual(expected);
  });

  it("brings the two totals together on the beat the figure swaps, then says so", () => {
    for (const scene of GUIDE_SCENES) {
      expect(GUIDE_BEATS[scene].matched).toBeGreaterThan(
        GUIDE_BEATS[scene].swap,
      );
    }
  });

  it.each([
    [0, "next"],
    [1, "next"],
    [2, "start"],
  ] as const)("scene %i → %s", (index, expected) => {
    expect(guideAction(index)).toBe(expected);
  });
});

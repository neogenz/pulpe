import { RECONCILE_GUIDE_SCENES } from "pulpe-shared";

import { GUIDE_BEATS, guideAction, guideFigures } from "./reconcile-guide";

describe("reconcile guide content", () => {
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
    for (const scene of RECONCILE_GUIDE_SCENES) {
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

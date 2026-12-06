import {
  guideAction,
  SEPARATED_GUIDE_SAMPLE,
  SEPARATED_GUIDE_STEPS,
  separatedGuideFigures,
} from "./separated-guide";

describe("separated guide", () => {
  it("derives the arrival figures from the four sample figures", () => {
    expect(SEPARATED_GUIDE_SAMPLE).toEqual({
      available: 3000,
      account: 4000,
      rent: 2400,
      share: 1500,
    });
    expect(separatedGuideFigures(SEPARATED_GUIDE_SAMPLE)).toEqual({
      accountAfterRent: 1600,
      availableAfterShare: 1500,
      accountAfterShare: 3100,
    });
  });

  it("follows a changed input, so a figure cannot be typed in by hand", () => {
    expect(
      separatedGuideFigures({
        available: 3000,
        account: 5000,
        rent: 2400,
        share: 1000,
      }),
    ).toEqual({
      accountAfterRent: 2600,
      availableAfterShare: 2000,
      accountAfterShare: 3600,
    });
  });

  it("goes next until the last scene, then done", () => {
    expect(SEPARATED_GUIDE_STEPS).toHaveLength(3);
    expect(SEPARATED_GUIDE_STEPS.map((_, index) => guideAction(index))).toEqual(
      ["next", "next", "done"],
    );
  });
});

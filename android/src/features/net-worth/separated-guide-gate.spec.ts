import {
  hasSeenSeparatedGuide,
  markSeparatedGuideSeen,
} from "./separated-guide-gate";

describe("separated guide gate", () => {
  it("is unseen until marked, then stays seen", () => {
    expect(hasSeenSeparatedGuide()).toBe(false);

    markSeparatedGuideSeen();

    expect(hasSeenSeparatedGuide()).toBe(true);
  });
});

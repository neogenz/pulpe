import {
  hasSeenReconcileValuesNotice,
  markReconcileValuesNoticeSeen,
  valuesNoticeOutcome,
} from "./reconcile-values-notice-gate";

describe("reconcile values notice gate", () => {
  it("is unseen until marked, then stays seen", () => {
    expect(hasSeenReconcileValuesNotice()).toBe(false);

    markReconcileValuesNoticeSeen();

    expect(hasSeenReconcileValuesNotice()).toBe(true);
  });

  it.each([
    { hasSeen: true, followedBefore: true, outcome: "none" },
    { hasSeen: true, followedBefore: false, outcome: "none" },
    { hasSeen: false, followedBefore: null, outcome: "none" },
    { hasSeen: false, followedBefore: false, outcome: "mark" },
    { hasSeen: false, followedBefore: true, outcome: "show" },
  ] as const)(
    "seen $hasSeen, followed before $followedBefore: $outcome",
    ({ outcome, ...input }) => {
      expect(valuesNoticeOutcome(input)).toBe(outcome);
    },
  );
});

/**
 * Content of the « Séparé du budget » guide, kept apart from the sheet so
 * every figure and button is tested without rendering. Web and iOS tell the
 * same story with the same numbers.
 */
export const SEPARATED_GUIDE_STEPS = ["separate", "spend", "share"] as const;
export type SeparatedGuideStep = (typeof SEPARATED_GUIDE_STEPS)[number];

export type SeparatedGuideSource = "auto" | "help";

/** The same example on the three platforms. */
export const SEPARATED_GUIDE_SAMPLE = {
  available: 4000,
  account: 3000,
  rent: 2000,
  share: 1000,
} as const;

/** The beat the last element of each scene enters on, so « Rejouer » waits for the end of its own scene. */
export const SEPARATED_GUIDE_LAST_BEATS = [1, 6, 5] as const;

export interface SeparatedGuideFigures {
  accountAfterRent: number;
  availableAfterShare: number;
  accountAfterShare: number;
}

/** The arrival figures are computed, never typed, so no scene contradicts the sample. */
export function separatedGuideFigures(sample: {
  available: number;
  account: number;
  rent: number;
  share: number;
}): SeparatedGuideFigures {
  const accountAfterRent = sample.account - sample.rent;
  return {
    accountAfterRent,
    availableAfterShare: sample.available - sample.share,
    accountAfterShare: accountAfterRent + sample.share,
  };
}

/** « Suivant » until the last scene, then « Compris ». */
export function guideAction(stepIndex: number): "next" | "done" {
  return stepIndex < SEPARATED_GUIDE_STEPS.length - 1 ? "next" : "done";
}

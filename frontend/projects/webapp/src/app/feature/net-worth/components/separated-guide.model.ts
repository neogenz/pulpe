/**
 * Content of the « Séparé du budget » guide, kept apart from the view so the figures and the
 * button choice are tested without rendering. iOS and Android tell the same story with the
 * same numbers.
 */
export const SEPARATED_GUIDE_SCENES = ['separate', 'spend', 'share'] as const;
export type SeparatedGuideScene = (typeof SEPARATED_GUIDE_SCENES)[number];

/** `auto`: the toggle was turned off for the first time on this device; `help`: « Comment ça marche ? ». */
export type SeparatedGuideSource = 'auto' | 'help';

export interface SeparatedGuideSample {
  available: number;
  account: number;
  rent: number;
  share: number;
}

export const SEPARATED_GUIDE_SAMPLE: SeparatedGuideSample = {
  available: 4000,
  account: 3000,
  rent: 2000,
  share: 1000,
};

/** The arrival figures, derived so a scene cannot contradict the sample. */
export function separatedGuideFigures(sample: SeparatedGuideSample) {
  const accountAfterRent = sample.account - sample.rent;
  return {
    accountAfterRent,
    availableAfterShare: sample.available - sample.share,
    accountAfterShare: accountAfterRent + sample.share,
  };
}

/** « Suivant » until the last scene, then « Compris ». */
export function guideAction(sceneIndex: number): 'next' | 'done' {
  return sceneIndex < SEPARATED_GUIDE_SCENES.length - 1 ? 'next' : 'done';
}

/**
 * Content of the « Comparer avec mes comptes » guide, kept apart from the page
 * so every figure and button is tested without rendering. Web and iOS tell the
 * same story with the same numbers: the total goes 1'000, then 900, then 800.
 */
export const GUIDE_SCENES = ["same", "gap", "card"] as const;
export type GuideScene = (typeof GUIDE_SCENES)[number];

export type GuideSource = "auto" | "help";
export type GuideOutcome = "completed" | "skipped";

export const GUIDE_SAMPLE = {
  start: 1000,
  essence: 100,
  restaurant: 100,
} as const;

/** The figures after each step are computed, so no scene contradicts another. */
export function guideAmounts(sample: typeof GUIDE_SAMPLE) {
  const afterEssence = sample.start - sample.essence;
  return { afterEssence, afterRestaurant: afterEssence - sample.restaurant };
}

/** The two totals a scene draws; `isSettled` is its end, which reduced motion shows at once. */
export function guideFigures(
  scene: GuideScene,
  isSettled: boolean,
): { bank: number; pulpe: number } {
  const { start } = GUIDE_SAMPLE;
  const { afterEssence, afterRestaurant } = guideAmounts(GUIDE_SAMPLE);
  if (scene === "same") return { bank: start, pulpe: start };
  if (scene === "gap") {
    return { bank: afterEssence, pulpe: isSettled ? afterEssence : start };
  }
  return {
    bank: isSettled ? afterRestaurant : afterEssence,
    pulpe: afterRestaurant,
  };
}

/** The beat each element of a scene enters on, from the web's validated scenes. */
export const GUIDE_BEATS = {
  same: { equal: 2, row: 0, tick: 0, swap: 0, matched: 3 },
  gap: { equal: 8, row: 3, tick: 6, swap: 7, matched: 9 },
  card: { equal: 7, row: 2, tick: 0, swap: 6, matched: 8 },
} as const satisfies Record<GuideScene, object>;

/** « Suivant » until the last scene, then « Comparer maintenant ». */
export function guideAction(sceneIndex: number): "next" | "start" {
  return sceneIndex < GUIDE_SCENES.length - 1 ? "next" : "start";
}
